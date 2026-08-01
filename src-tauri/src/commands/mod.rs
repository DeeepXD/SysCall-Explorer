use crate::{
    error::Result,
    export::{self, ExportRequest, SessionDocument},
    process::{ProcessInfo, ProcessService},
    state::AppState,
    tracing_backend::session::TraceSession,
};
use tauri::{AppHandle, State};

#[tauri::command]
pub fn list_processes(processes: State<'_, ProcessService>) -> Result<Vec<ProcessInfo>> {
    processes.list()
}

#[tauri::command]
pub async fn start_trace(
    pid: u32,
    app: AppHandle,
    state: State<'_, AppState>,
    processes: State<'_, ProcessService>,
) -> Result<TraceSession> {
    let process = processes.find(pid)?;
    state.traces.start(app, process).await
}

#[tauri::command]
pub async fn stop_trace(session_id: String, state: State<'_, AppState>) -> Result<()> {
    state.traces.stop(&session_id).await
}

#[tauri::command]
pub async fn set_trace_paused(
    session_id: String,
    paused: bool,
    state: State<'_, AppState>,
) -> Result<()> {
    state.traces.set_paused(&session_id, paused).await
}

#[tauri::command]
pub async fn export_session(request: ExportRequest) -> Result<String> {
    export::export(request)
        .await
        .map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn open_session(path: String) -> Result<SessionDocument> {
    export::open(&path).await
}
