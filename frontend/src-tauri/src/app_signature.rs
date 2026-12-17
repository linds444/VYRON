//! Read-only, user-selected platform signature checks. Invocations accept no path or flags.
#[cfg(any(target_os = "macos", windows))]
use std::{fs, path::PathBuf};
#[cfg(any(target_os = "macos", windows, test))]
use std::path::Path;

#[cfg(any(target_os = "macos", windows))]
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::WebviewWindow;
#[cfg(any(target_os = "macos", windows))]
use tauri_plugin_dialog::{DialogExt, FilePath};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    result: &'static str,
    code: Option<i32>,
}

#[cfg(any(target_os = "macos", windows))]
static BUSY: AtomicBool = AtomicBool::new(false);
#[cfg(any(target_os = "macos", windows))]
struct Flight;
#[cfg(any(target_os = "macos", windows))]
impl Drop for Flight {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::Release);
    }
}

#[tauri::command]
pub fn app_signature_supported(window: WebviewWindow) -> bool {
    window.label() == "main" && cfg!(any(target_os = "macos", windows))
}

#[tauri::command]
pub async fn app_signature_check(window: WebviewWindow) -> Result<Verdict, &'static str> {
    if !app_signature_supported(window.clone()) {
        return Err("App signature verification is not available in this viewer.");
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    return Err("App signature verification is not available on this platform.");
    #[cfg(any(target_os = "macos", windows))]
    {
        // Transfer the single-flight guard to the worker; even a dropped IPC call cannot
        // start another verification until the picker/backend actually exits.
        if BUSY.swap(true, Ordering::AcqRel) {
            return Err("Another app signature check is already in progress.");
        }
        let flight = Flight;
        tauri::async_runtime::spawn_blocking(move || {
            let _flight = flight;
            let dialog = window.dialog().file().set_title("Choose an installed application to verify");
            #[cfg(windows)]
            let dialog = dialog.add_filter("Windows applications", &["exe"]);
            let path = match dialog.blocking_pick_file() {
                None => return Ok(Verdict { result: "cancelled", code: None }),
                Some(FilePath::Path(path)) => path,
                Some(_) => return Err("Select a local application."),
            };
            let path = checked_path(&path)?;
            let code = platform::check(&path)?;
            Ok(Verdict { result: if code == 0 { "valid" } else { "notVerified" }, code: Some(code) })
        }).await.map_err(|_| "Application verification did not complete.")?
    }
}

#[cfg(any(target_os = "macos", windows, test))]
fn extension_is(path: &Path, expected: &str) -> bool {
    path.extension().and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case(expected))
}

#[cfg(any(target_os = "macos", windows))]
fn checked_path(path: &Path) -> Result<PathBuf, &'static str> {
    if !path.is_absolute() {
        return Err("Select an installed application on a local drive.");
    }
    #[cfg(target_os = "macos")]
    if !mac_app_root(path) || !extension_is(path, "app") {
        return Err("Select a .app in /Applications or /System/Applications.");
    }
    #[cfg(windows)]
    fixed_drive(path)?;

    let original = fs::symlink_metadata(path).map_err(|_| "The selected application is unavailable.")?;
    if original.file_type().is_symlink() {
        return Err("Symbolic links are not supported.");
    }
    let canonical = path.canonicalize().map_err(|_| "The selected application is unavailable.")?;
    #[cfg(target_os = "macos")]
    if !extension_is(&canonical, "app") || !original.is_dir() || !mac_app_root(&canonical) {
        return Err("Select a .app in /Applications or /System/Applications.");
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if !extension_is(path, "exe") || !extension_is(&canonical, "exe")
            || !original.is_file() || original.len() > 512 * 1024 * 1024
            || original.file_attributes() & 0x400 != 0 {
            return Err("Select a regular .exe up to 512 MiB on a fixed local drive.");
        }
        fixed_drive(&canonical)?;
    }
    Ok(canonical)
}

#[cfg(target_os = "macos")]
fn mac_app_root(path: &Path) -> bool {
    use std::path::Component;
    !path.components().any(|component| matches!(component, Component::ParentDir))
        && (path.starts_with("/Applications") || path.starts_with("/System/Applications"))
}

#[cfg(windows)]
fn fixed_drive(candidate: &Path) -> Result<(), &'static str> {
    use std::path::{Component, Prefix};
    let letter = match candidate.components().next() {
        Some(Component::Prefix(prefix)) => match prefix.kind() {
            Prefix::Disk(letter) | Prefix::VerbatimDisk(letter) => letter,
            _ => return Err("Network paths are not supported."),
        },
        _ => return Err("Select a file on a local drive."),
    };
    let root = [letter as u16, b':' as u16, b'\\' as u16, 0];
    // SAFETY: root is a valid NUL-terminated UTF-16 drive root.
    let drive_type = unsafe { windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(root.as_ptr()) };
    if drive_type != 3 { // DRIVE_FIXED
        return Err("Select a file on a fixed local drive.");
    }
    Ok(())
}

#[cfg(target_os = "macos")]
mod platform {
    use super::Path;
    use std::{ffi::c_void, os::unix::ffi::OsStrExt, ptr::{null, null_mut}};

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFURLCreateFromFileSystemRepresentation(
            alloc: *const c_void, bytes: *const u8, length: isize, is_directory: u8,
        ) -> *const c_void;
        fn CFRelease(value: *const c_void);
    }

    #[link(name = "Security", kind = "framework")]
    extern "C" {
        fn SecStaticCodeCreateWithPath(
            url: *const c_void, flags: u32, code: *mut *const c_void,
        ) -> i32;
        fn SecStaticCodeCheckValidity(
            code: *const c_void, flags: u32, requirements: *const c_void,
        ) -> i32;
    }

    pub(super) fn check(path: &Path) -> Result<i32, &'static str> {
        let bytes = path.as_os_str().as_bytes();
        // Values from Apple's public SecStaticCode.h / CSCommon.h. Avoid gatekeeper
        // and notarization assessment; network is disabled explicitly.
        const FLAGS: u32 = (1 << 0) | (1 << 3) | (1 << 4) | (1 << 29);
        // SAFETY: valid OS filesystem bytes/length, non-null objects released once.
        unsafe {
            let url = CFURLCreateFromFileSystemRepresentation(null(), bytes.as_ptr(), bytes.len() as isize, 1);
            if url.is_null() { return Err("Could not open the selected app bundle."); }
            let mut code = null();
            let result = SecStaticCodeCreateWithPath(url, 0, &mut code);
            CFRelease(url);
            if result != 0 || code.is_null() {
                if !code.is_null() { CFRelease(code); }
                return if result != 0 { Ok(result) } else { Err("Could not read app signature metadata.") };
            }
            let result = SecStaticCodeCheckValidity(code, FLAGS, null_mut());
            CFRelease(code);
            Ok(result)
        }
    }
}

#[cfg(windows)]
mod platform {
    use super::Path;
    use std::{fs::OpenOptions, mem::size_of, os::windows::{ffi::OsStrExt, fs::{MetadataExt, OpenOptionsExt}, io::AsRawHandle}, ptr::null_mut};
    use windows_sys::Win32::Security::WinTrust::*;

    pub(super) fn check(path: &Path) -> Result<i32, &'static str> {
        let file = OpenOptions::new()
            .read(true)
            .share_mode(1) // FILE_SHARE_READ: don't permit concurrent writes/deletion.
            .custom_flags(0x00200000) // FILE_FLAG_OPEN_REPARSE_POINT
            .open(path).map_err(|_| "Application is locked or unavailable.")?;
        let metadata = file.metadata().map_err(|_| "Application is unavailable.")?;
        if !metadata.is_file() || metadata.len() > 512 * 1024 * 1024 || metadata.file_attributes() & 0x400 != 0 {
            return Err("Cannot verify a non-regular or oversized application.");
        }
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        let mut file_info = WINTRUST_FILE_INFO {
            cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
            pcwszFilePath: wide.as_ptr(), hFile: file.as_raw_handle().cast(), pgKnownSubject: null_mut(),
        };
        let mut data = WINTRUST_DATA {
            cbStruct: size_of::<WINTRUST_DATA>() as u32,
            dwUIChoice: WTD_UI_NONE,
            fdwRevocationChecks: WTD_REVOKE_NONE,
            dwUnionChoice: WTD_CHOICE_FILE,
            Anonymous: WINTRUST_DATA_0 { pFile: &mut file_info },
            dwStateAction: WTD_STATEACTION_VERIFY,
            dwProvFlags: WTD_CACHE_ONLY_URL_RETRIEVAL | WTD_REVOCATION_CHECK_NONE | WTD_DISABLE_MD2_MD4,
            ..Default::default()
        };
        let mut policy = WINTRUST_ACTION_GENERIC_VERIFY_V2;
        // SAFETY: wintrust structs and backing file, strings, and GUID remain valid
        // until the corresponding CLOSE call releases any native state.
        unsafe {
            let status = WinVerifyTrust(null_mut(), &mut policy, (&mut data as *mut WINTRUST_DATA).cast());
            data.dwStateAction = WTD_STATEACTION_CLOSE;
            WinVerifyTrust(null_mut(), &mut policy, (&mut data as *mut WINTRUST_DATA).cast());
            Ok(status)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn permits_only_exact_final_extension() {
        assert!(extension_is(Path::new("Example APP.APP"), "app"));
        assert!(extension_is(Path::new("my-app.EXE"), "exe"));
        assert!(!extension_is(Path::new("my-app.exe.txt"), "exe"));
        assert!(!extension_is(Path::new("my-app"), "app"));
    }
}
