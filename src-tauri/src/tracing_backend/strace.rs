use super::backend::{SpawnedTrace, TraceBackend, TraceRequest};
use crate::error::{AppError, Result};
use async_trait::async_trait;
use std::process::Stdio;
use tokio::process::{Child, Command};

#[derive(Default)]
pub struct StraceBackend;

#[async_trait]
impl TraceBackend for StraceBackend {
    fn name(&self) -> &'static str {
        "strace"
    }

    async fn start(&self, request: &TraceRequest) -> Result<SpawnedTrace> {
        if request.pid == 0 {
            return Err(AppError::InvalidPid(request.pid));
        }
        if !std::path::Path::new(&format!("/proc/{}", request.pid)).exists() {
            return Err(AppError::ProcessExited(request.pid));
        }

        let mut command = Command::new("strace");
        command
            .args([
                "-f",
                "-ttt",
                "-T",
                "-s",
                "256",
                "-p",
                &request.pid.to_string(),
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = command.spawn().map_err(|error| match error.kind() {
            std::io::ErrorKind::NotFound => AppError::MissingStrace,
            std::io::ErrorKind::PermissionDenied => AppError::PermissionDenied(request.pid),
            _ => AppError::SubprocessStartup(error.to_string()),
        })?;
        let output = child
            .stderr
            .take()
            .ok_or_else(|| AppError::SubprocessStartup("strace stderr was not captured".into()))?;
        Ok(SpawnedTrace { child, output })
    }

    async fn stop(&self, child: &mut Child) -> Result<()> {
        if child.try_wait()?.is_some() {
            return Ok(());
        }
        child.start_kill()?;
        child.wait().await?;
        Ok(())
    }
}
