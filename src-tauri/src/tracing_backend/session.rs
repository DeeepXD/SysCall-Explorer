use super::{
    backend::{TraceBackend, TraceRequest},
    parser::{SyscallEvent, TraceParser},
    strace::StraceBackend,
};
use crate::{
    error::{AppError, Result},
    process::ProcessInfo,
};
use serde::Serialize;
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc,
    },
};
use tauri::{AppHandle, Emitter};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Child,
    sync::{mpsc, Mutex},
    task::JoinHandle,
};
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};
use uuid::Uuid;

const EVENT_QUEUE_CAPACITY: usize = 2_048;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TraceSession {
    pub id: String,
    pub process: ProcessInfo,
    pub backend: String,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TraceStatus {
    session_id: String,
    state: &'static str,
    message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DropNotice {
    session_id: String,
    dropped: u64,
}

struct ActiveSession {
    child: Arc<Mutex<Child>>,
    cancel: CancellationToken,
    paused: Arc<AtomicBool>,
    tasks: Vec<JoinHandle<()>>,
}

pub struct TraceManager {
    backend: Arc<dyn TraceBackend>,
    active: Arc<Mutex<HashMap<String, ActiveSession>>>,
    starting: Mutex<()>,
}

impl Default for TraceManager {
    fn default() -> Self {
        Self {
            backend: Arc::new(StraceBackend),
            active: Arc::new(Mutex::new(HashMap::new())),
            starting: Mutex::new(()),
        }
    }
}

impl TraceManager {
    pub async fn start(&self, app: AppHandle, process: ProcessInfo) -> Result<TraceSession> {
        let _starting = self.starting.lock().await;
        if !self.active.lock().await.is_empty() {
            return Err(AppError::TraceAlreadyRunning);
        }

        let session = TraceSession {
            id: Uuid::new_v4().to_string(),
            process: process.clone(),
            backend: self.backend.name().to_owned(),
            started_at: chrono::Utc::now().to_rfc3339(),
        };
        let request = TraceRequest {
            pid: process.pid,
            process_name: process.name.clone(),
        };
        let spawned = self.backend.start(&request).await?;
        let child = Arc::new(Mutex::new(spawned.child));
        let cancel = CancellationToken::new();
        let paused = Arc::new(AtomicBool::new(false));
        let dropped = Arc::new(AtomicU64::new(0));
        let (sender, mut receiver) = mpsc::channel::<SyscallEvent>(EVENT_QUEUE_CAPACITY);

        self.active.lock().await.insert(
            session.id.clone(),
            ActiveSession {
                child: child.clone(),
                cancel: cancel.clone(),
                paused: paused.clone(),
                tasks: Vec::new(),
            },
        );

        let emit_app = app.clone();
        let emit_cancel = cancel.clone();
        let emit_session_id = session.id.clone();
        let emit_dropped = dropped.clone();
        let emitter = tokio::spawn(async move {
            let mut reported_dropped = 0;
            let mut drop_timer = tokio::time::interval(std::time::Duration::from_millis(250));
            loop {
                tokio::select! {
                    _ = emit_cancel.cancelled() => break,
                    _ = drop_timer.tick() => {
                        let current_dropped = emit_dropped.load(Ordering::Relaxed);
                        if current_dropped != reported_dropped {
                            reported_dropped = current_dropped;
                            let _ = emit_app.emit("trace://dropped", DropNotice {
                                session_id: emit_session_id.clone(),
                                dropped: current_dropped,
                            });
                        }
                    }
                    event = receiver.recv() => {
                        let Some(event) = event else { break; };
                        if let Err(error) = emit_app.emit("trace://event", event) {
                            warn!(%error, "could not emit trace event");
                        }
                    }
                }
            }
        });

        let read_app = app.clone();
        let read_cancel = cancel.clone();
        let read_paused = paused.clone();
        let read_dropped = dropped.clone();
        let read_session_id = session.id.clone();
        let read_child = child.clone();
        let active = self.active.clone();
        let pid = process.pid;
        let process_name = process.name.clone();
        let reader = tokio::spawn(async move {
            let mut lines = BufReader::new(spawned.output).lines();
            let mut parser = TraceParser::new(read_session_id.clone(), pid, process_name);
            let mut terminal_error = false;

            loop {
                let next = tokio::select! {
                    _ = read_cancel.cancelled() => return,
                    line = lines.next_line() => line,
                };
                match next {
                    Ok(Some(line)) => {
                        if line.contains("Operation not permitted")
                            || line.contains("Permission denied")
                        {
                            terminal_error = true;
                            let _ = read_app.emit("trace://status", TraceStatus {
                                session_id: read_session_id.clone(),
                                state: "error",
                                message: Some(format!(
                                    "Permission denied while attaching to PID {pid}. Check ptrace_scope or trace a process you own."
                                )),
                            });
                        }
                        if let Some(event) = parser.parse_line(&line) {
                            if read_paused.load(Ordering::Relaxed)
                                || sender.try_send(event).is_err()
                            {
                                read_dropped.fetch_add(1, Ordering::Relaxed);
                            }
                        }
                    }
                    Ok(None) => break,
                    Err(error) => {
                        terminal_error = true;
                        let _ = read_app.emit(
                            "trace://status",
                            TraceStatus {
                                session_id: read_session_id.clone(),
                                state: "error",
                                message: Some(format!("Could not read strace output: {error}")),
                            },
                        );
                        break;
                    }
                }
            }

            let _ = read_child.lock().await.wait().await;
            active.lock().await.remove(&read_session_id);
            if !terminal_error {
                let _ = read_app.emit(
                    "trace://status",
                    TraceStatus {
                        session_id: read_session_id,
                        state: "ended",
                        message: Some("The traced process or strace exited.".into()),
                    },
                );
            }
        });

        if let Some(active) = self.active.lock().await.get_mut(&session.id) {
            active.tasks.extend([reader, emitter]);
        }

        app.emit(
            "trace://status",
            TraceStatus {
                session_id: session.id.clone(),
                state: "started",
                message: None,
            },
        )
        .ok();
        info!(pid = process.pid, session_id = %session.id, "trace started");
        Ok(session)
    }

    pub async fn stop(&self, session_id: &str) -> Result<()> {
        let Some(active) = self.active.lock().await.remove(session_id) else {
            return Err(AppError::NoActiveTrace);
        };
        active.cancel.cancel();
        let mut child = active.child.lock().await;
        self.backend.stop(&mut child).await?;
        drop(child);
        for task in active.tasks {
            let _ = task.await;
        }
        info!(session_id, "trace stopped");
        Ok(())
    }

    pub async fn set_paused(&self, session_id: &str, paused: bool) -> Result<()> {
        let active = self.active.lock().await;
        let session = active.get(session_id).ok_or(AppError::NoActiveTrace)?;
        session.paused.store(paused, Ordering::Relaxed);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_queue_is_explicitly_bounded() {
        let (sender, _receiver) = mpsc::channel::<u8>(2);
        assert!(sender.try_send(1).is_ok());
        assert!(sender.try_send(2).is_ok());
        assert!(sender.try_send(3).is_err());
        assert_eq!(EVENT_QUEUE_CAPACITY, 2_048);
    }
}
