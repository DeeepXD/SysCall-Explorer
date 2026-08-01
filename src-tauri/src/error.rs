use serde::ser::{Serialize, SerializeStruct, Serializer};
use std::io;
use thiserror::Error;

pub type Result<T> = std::result::Result<T, AppError>;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("strace is not installed")]
    MissingStrace,
    #[error("permission denied while attaching to process {0}")]
    PermissionDenied(u32),
    #[error("invalid process ID: {0}")]
    InvalidPid(u32),
    #[error("process {0} exited")]
    ProcessExited(u32),
    #[allow(dead_code)]
    #[error("trace output could not be parsed: {0}")]
    Parser(String),
    #[error("trace export failed: {0}")]
    Export(String),
    #[error("a trace is already running")]
    TraceAlreadyRunning,
    #[error("no active trace exists")]
    NoActiveTrace,
    #[error("strace could not be started: {0}")]
    SubprocessStartup(String),
    #[error("invalid session file: {0}")]
    InvalidSession(String),
    #[error("I/O operation failed: {0}")]
    Io(#[from] io::Error),
}

impl AppError {
    fn code(&self) -> &'static str {
        match self {
            Self::MissingStrace => "missing_strace",
            Self::PermissionDenied(_) => "permission_denied",
            Self::InvalidPid(_) => "invalid_pid",
            Self::ProcessExited(_) => "process_exited",
            Self::Parser(_) => "parser_failure",
            Self::Export(_) => "export_failure",
            Self::TraceAlreadyRunning => "trace_already_running",
            Self::NoActiveTrace => "no_active_trace",
            Self::SubprocessStartup(_) => "subprocess_startup_failure",
            Self::InvalidSession(_) => "invalid_session",
            Self::Io(_) => "io_failure",
        }
    }

    fn public_message(&self) -> String {
        match self {
            Self::Io(_) => "A local file operation failed. Check the path and permissions.".into(),
            Self::Parser(_) => {
                "A trace line could not be parsed. Its raw text was preserved.".into()
            }
            other => other.to_string(),
        }
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let mut state = serializer.serialize_struct("AppError", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.public_message())?;
        state.end()
    }
}
