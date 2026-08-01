mod commands;
mod error;
mod export;
mod process;
mod state;
mod tracing_backend;

use process::ProcessService;
use state::AppState;
use tracing_subscriber::EnvFilter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .with_target(false)
        .compact()
        .init();

    let state = AppState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .manage(ProcessService::default())
        .invoke_handler(tauri::generate_handler![
            commands::list_processes,
            commands::start_trace,
            commands::stop_trace,
            commands::set_trace_paused,
            commands::export_session,
            commands::open_session,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run SysCall Explorer");
}
