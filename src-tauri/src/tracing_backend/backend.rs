use crate::error::Result;
use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use tokio::process::{Child, ChildStderr};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TraceRequest {
    pub pid: u32,
    pub process_name: String,
}

pub struct SpawnedTrace {
    pub child: Child,
    pub output: ChildStderr,
}

#[async_trait]
pub trait TraceBackend: Send + Sync {
    fn name(&self) -> &'static str;
    async fn start(&self, request: &TraceRequest) -> Result<SpawnedTrace>;
    async fn stop(&self, child: &mut Child) -> Result<()>;
}
