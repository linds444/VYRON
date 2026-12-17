use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tokio::sync::Mutex;

static BLOCKED: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

#[tauri::command]
pub fn operator_blocks(
    window: tauri::WebviewWindow,
    block: Option<String>,
) -> Result<Vec<String>, String> {
    if window.label() != "main" {
        return Err("Main window required".into());
    }
    let mut blocked = BLOCKED.lock().map_err(|_| "Policy unavailable")?;
    if let Some(action) = block {
        super::actions::plan(std::env::consts::OS, &action, true)?;
        if !blocked.contains(&action) {
            blocked.push(action);
            GENERATION.fetch_add(1, Ordering::SeqCst);
        }
    }
    Ok(blocked.clone())
}

static ASSISTED: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn set_assisted(window: tauri::WebviewWindow, enabled: bool) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Main window required".into());
    }
    ASSISTED.store(enabled, Ordering::SeqCst);
    GENERATION.fetch_add(1, Ordering::SeqCst);
    Ok(())
}

static GENERATION: AtomicU64 = AtomicU64::new(0);
static BUSY: Mutex<()> = Mutex::const_new(());

#[tauri::command]
pub fn stop_operator() {
    ASSISTED.store(false, Ordering::SeqCst);
    GENERATION.fetch_add(1, Ordering::SeqCst);
}

#[derive(serde::Serialize)]
pub struct Outcome {
    output: String,
    elapsed_ms: u128,
}

#[tauri::command]
pub async fn run_operator(
    window: tauri::WebviewWindow,
    action: String,
    assisted: bool,
) -> Result<Outcome, String> {
    if window.label() != "main" {
        return Err("Main window required".into());
    }
    let _guard = BUSY.try_lock().map_err(|_| "Operator busy")?;
    let generation = GENERATION.load(Ordering::SeqCst);
    if BLOCKED
        .lock()
        .map_err(|_| "Policy unavailable")?
        .contains(&action)
    {
        return Err("Denied".into());
    }
    let plan = super::actions::plan(
        std::env::consts::OS,
        &action,
        assisted && ASSISTED.load(Ordering::SeqCst),
    )?;
    let app = window.clone();
    let approved = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .message(plan.preview)
            .title("VYRON • Approve once")
            .buttons(MessageDialogButtons::OkCancel)
            .blocking_show()
    })
    .await
    .map_err(|_| "Approval unavailable")?;
    if !approved {
        return Err("Denied".into());
    }
    if generation != GENERATION.load(Ordering::SeqCst) {
        return Err("Cancelled".into());
    }
    let start = Instant::now();
    let mut command = tokio::process::Command::new(plan.executable);
    command.args(plan.args).kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    let cancel = async {
        while generation == GENERATION.load(Ordering::SeqCst) {
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    };
    tokio::select! {
        biased;
        _=cancel=>Err("Cancelled".into()),
        _=tokio::time::sleep(Duration::from_secs(10))=>Err("Verification timed out".into()),
        result=command.output()=>{
            let out=result.map_err(|_|"Native adapter unavailable")?;
            if generation != GENERATION.load(Ordering::SeqCst) { return Err("Cancelled; a native action already issued may not be reversible".into()); }
            if !out.status.success() || out.stdout.iter().all(u8::is_ascii_whitespace){
                return Err("Unable to verify. Check app availability and OS permissions.".into())
            }
            Ok(Outcome{output:String::from_utf8_lossy(&out.stdout).chars().take(16000).collect(),elapsed_ms:start.elapsed().as_millis()})
        }
    }
}
