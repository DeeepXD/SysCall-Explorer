use crate::tracing_backend::TraceManager;

pub struct AppState {
    pub traces: TraceManager,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            traces: TraceManager::default(),
        }
    }
}
