//! A single bounded, user-selected, local-only watch. No path is accepted from the webview.
use sha2::{Digest, Sha256};
use std::{
    collections::VecDeque,
    fs::{self, File, Metadata, OpenOptions},
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{Manager, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, FilePath};

const LIMIT: u64 = 16 * 1024 * 1024;
const MAX_FILES: usize = 4;
const SESSION: Duration = Duration::from_secs(15 * 60);
const SPACING: Duration = Duration::from_secs(12);

#[derive(Default)]
pub struct Registry(Mutex<Slots>);

#[derive(Default)]
struct Slots {
    active: Option<Watch>,
    stopped: VecDeque<String>,
}

struct Watch {
    id: String,
    live: Arc<AtomicBool>,
    expires: Instant,
    next_check: Instant,
    files: Option<Vec<Selected>>,
}
impl Drop for Watch {
    fn drop(&mut self) {
        self.live.store(false, Ordering::Release);
    }
}

struct Selected {
    path: PathBuf,
    file: File,
    baseline: [u8; 32],
}

type Result<T> = std::result::Result<T, String>;

fn denied() -> String {
    "This file-watch session is no longer authorized.".to_string()
}

fn window_allowed(window: &WebviewWindow) -> Result<()> {
    if window.label() == "main" { Ok(()) } else { Err(denied()) }
}

fn allowed_file(metadata: &Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Do not use reparse points (including symlinks and cloud placeholders).
        if metadata.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    metadata.is_file() && metadata.len() <= LIMIT
}

#[cfg(unix)]
fn same_file(a: &Metadata, b: &Metadata) -> bool {
    use std::os::unix::fs::MetadataExt;
    a.ino() == b.ino() && a.dev() == b.dev()
}

#[cfg(not(unix))]
fn same_file(a: &Metadata, b: &Metadata) -> bool {
    // Windows reads stay bound to the original retained OS handle. Compare the current
    // pathname against its handle metadata as a best-effort replacement warning.
    a.created().is_ok() && a.created().ok() == b.created().ok()
        && a.modified().ok() == b.modified().ok() && a.len() == b.len()
}

fn unavailable() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "Selected file unavailable")
}

fn fingerprint(path: &Path, file: &mut File, live: &AtomicBool) -> io::Result<[u8; 32]> {
    if !live.load(Ordering::Acquire) {
        return Err(unavailable());
    }
    let before = file.metadata()?;
    let at_path = fs::symlink_metadata(path)?;
    if !allowed_file(&before) || !allowed_file(&at_path) || !same_file(&before, &at_path) {
        return Err(unavailable());
    }
    file.seek(SeekFrom::Start(0))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0; 64 * 1024];
    let mut count = 0;
    loop {
        if !live.load(Ordering::Acquire) {
            return Err(unavailable());
        }
        let n = file.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        count += n as u64;
        if count > LIMIT {
            return Err(unavailable());
        }
        hasher.update(&buffer[..n]);
    }
    let after = file.metadata()?;
    let at_path = fs::symlink_metadata(path)?;
    if !live.load(Ordering::Acquire) || !allowed_file(&after) || !allowed_file(&at_path)
        || !same_file(&after, &at_path) || count != before.len() || count != after.len()
        || before.modified()? != after.modified()? {
        return Err(unavailable());
    }
    Ok(hasher.finalize().into())
}

fn select(path: PathBuf, live: &AtomicBool) -> io::Result<Selected> {
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        if !matches!(path.components().next(), Some(Component::Prefix(prefix))
            if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_))) {
            return Err(unavailable());
        }
    }
    if !path.is_absolute() || !live.load(Ordering::Acquire)
        || !allowed_file(&fs::symlink_metadata(&path)?) {
        return Err(unavailable());
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        // Fail closed if a FIFO or final symlink replaces the selected path between
        // metadata check and open.
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(0x00200000); // FILE_FLAG_OPEN_REPARSE_POINT
    }
    let mut file = options.open(&path)?;
    let baseline = fingerprint(&path, &mut file, live)?;
    Ok(Selected { path, file, baseline })
}

#[tauri::command]
pub async fn integrity_begin(window: WebviewWindow, id: String) -> Result<usize> {
    window_allowed(&window)?;
    if id.len() != 32 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(denied());
    }
    let app = window.app_handle().clone();
    let live = Arc::new(AtomicBool::new(true));
    {
        let registry = app.state::<Registry>();
        let mut slot = registry.0.lock().map_err(|_| denied())?;
        if slot.stopped.contains(&id) {
            return Err(denied());
        }
        if slot.active.as_ref().is_some_and(|watch| Instant::now() < watch.expires) {
            return Err("A file watch is already active or waiting on the file picker.".into());
        }
        slot.active = Some(Watch {
            id: id.clone(), live: live.clone(), expires: Instant::now() + SESSION,
            next_check: Instant::now() + SPACING, files: None,
        });
    }
    let expiry_app = app.clone();
    let expiry_id = id.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SESSION).await;
        clear(&expiry_app.state::<Registry>(), &expiry_id);
    });

    let picked = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<Selected>> {
        let paths = window
            .dialog()
            .file()
            .set_title("Choose up to four files to monitor for 15 minutes")
            .blocking_pick_files()
            .ok_or_else(|| "No files selected.".to_string())?;
        if paths.is_empty() || paths.len() > MAX_FILES {
            return Err("Select between one and four files.".into());
        }
        paths.into_iter().map(|path| match path {
            FilePath::Path(path) => select(path, &live)
                .map_err(|_| "Cannot monitor one or more selected files (16 MiB each, regular files only).".into()),
            _ => Err("Select local files only.".into()),
        }).collect()
    }).await.map_err(|_| "The file picker could not complete.".to_string())
        .and_then(|output| output);

    let registry = app.state::<Registry>();
    let mut slot = registry.0.lock().map_err(|_| denied())?;
    let watch = slot.active.as_mut().filter(|watch| watch.id == id && Instant::now() < watch.expires)
        .ok_or_else(denied)?;
    match picked {
        Ok(files) => {
            let count = files.len();
            watch.files = Some(files);
            watch.next_check = Instant::now() + SPACING;
            Ok(count)
        }
        Err(error) => {
            slot.active = None;
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn integrity_check(window: WebviewWindow, id: String) -> Result<Vec<Option<bool>>> {
    window_allowed(&window)?;
    let app = window.app_handle().clone();
    let (mut files, live) = {
        let registry = app.state::<Registry>();
        let mut slot = registry.0.lock().map_err(|_| denied())?;
        let watch = slot.active.as_mut().filter(|w| w.id == id && Instant::now() < w.expires)
            .ok_or_else(denied)?;
        if Instant::now() < watch.next_check {
            return Err("File integrity checks are rate-limited.".into());
        }
        let files = watch.files.take().ok_or_else(denied)?;
        (files, watch.live.clone())
    };
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut output = Vec::with_capacity(files.len());
        for selected in &mut files {
            let outcome = fingerprint(&selected.path, &mut selected.file, &live)
                .ok().map(|digest| digest != selected.baseline);
            output.push(outcome);
            if outcome.is_none() { break; }
        }
        (files, output)
    }).await.map_err(|_| "File integrity check did not complete.".to_string());

    let registry = app.state::<Registry>();
    let mut slot = registry.0.lock().map_err(|_| denied())?;
    let watch = slot.active.as_mut().filter(|w| w.id == id && Instant::now() < w.expires)
        .ok_or_else(denied)?;
    match result {
        Ok((files, output)) => {
            if output.iter().all(Option::is_some) {
                watch.files = Some(files);
                watch.next_check = Instant::now() + SPACING;
            } else {
                slot.active = None;
            }
            Ok(output)
        }
        Err(error) => {
            slot.active = None;
            Err(error)
        }
    }
}

fn clear(registry: &Registry, id: &str) {
    if let Ok(mut slot) = registry.0.lock() {
        if slot.active.as_ref().is_some_and(|watch| watch.id == id) {
            slot.active = None;
        }
    }
}

#[tauri::command]
pub fn integrity_stop(window: WebviewWindow, id: String) -> Result<()> {
    window_allowed(&window)?;
    let registry = window.state::<Registry>();
    let mut slot = registry.0.lock().map_err(|_| denied())?;
    if id.len() == 32 && id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        if slot.active.as_ref().is_some_and(|watch| watch.id == id) {
            slot.active = None;
        }
        if !slot.stopped.contains(&id) {
            if slot.stopped.len() >= 25 { slot.stopped.pop_front(); }
            slot.stopped.push_back(id);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{env, sync::atomic::AtomicU64};
    static NEXT: AtomicU64 = AtomicU64::new(0);

    fn fixture() -> PathBuf {
        let serial = NEXT.fetch_add(1, Ordering::Relaxed);
        let dir = env::temp_dir().join(format!("vyron-integrity-{}-{serial}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        dir
    }

    #[test]
    fn detects_content_change_without_returning_contents() {
        let dir = fixture();
        let path = dir.join("report.txt");
        fs::write(&path, b"alpha").unwrap();
        let live = AtomicBool::new(true);
        let mut selection = select(path.clone(), &live).unwrap();
        assert_eq!(selection.baseline, fingerprint(&path, &mut selection.file, &live).unwrap());
        fs::write(&path, b"bravo").unwrap();
        assert_ne!(selection.baseline, fingerprint(&path, &mut selection.file, &live).unwrap());
        live.store(false, Ordering::Release);
        assert!(fingerprint(&path, &mut selection.file, &live).is_err());
        drop(selection);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rejects_directory_and_over_limit() {
        let dir = fixture();
        let path = dir.join("large.txt");
        let file = File::create(&path).unwrap();
        file.set_len(LIMIT + 1).unwrap();
        drop(file);
        let live = AtomicBool::new(true);
        assert!(select(dir.clone(), &live).is_err());
        assert!(select(path, &live).is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlink_and_stops_on_replacement_instead_of_reading_it() {
        use std::os::unix::fs::symlink;
        let dir = fixture();
        let path = dir.join("report.txt");
        let target = dir.join("unselected.txt");
        fs::write(&target, b"private").unwrap();
        let live = AtomicBool::new(true);
        symlink(&target, &path).unwrap();
        assert!(select(path.clone(), &live).is_err());
        fs::remove_file(&path).unwrap();
        fs::write(&path, b"chosen").unwrap();
        let mut selection = select(path.clone(), &live).unwrap();
        fs::rename(&path, dir.join("old.txt")).unwrap();
        fs::write(&path, b"replacement").unwrap();
        assert!(fingerprint(&path, &mut selection.file, &live).is_err());
        drop(selection);
        fs::remove_dir_all(dir).unwrap();
    }
}
