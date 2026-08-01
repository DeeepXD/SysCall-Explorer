use crate::{
    error::{AppError, Result},
    process::ProcessInfo,
    tracing_backend::parser::SyscallEvent,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Component, Path, PathBuf};

const MAX_IMPORT_BYTES: u64 = 128 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionMetadata {
    pub application_version: String,
    pub trace_start_time: String,
    pub trace_end_time: Option<String>,
    pub selected_process: ProcessInfo,
    pub backend_name: String,
    pub event_count: usize,
    pub filters_used: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDocument {
    pub metadata: SessionMetadata,
    pub events: Vec<SyscallEvent>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub directory: String,
    pub filename: String,
    pub format: ExportFormat,
    pub metadata: SessionMetadata,
    pub events: Vec<SyscallEvent>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExportFormat {
    Json,
    Jsonl,
}

impl ExportFormat {
    fn extension(self) -> &'static str {
        match self {
            Self::Json => "json",
            Self::Jsonl => "jsonl",
        }
    }
}

pub async fn export(request: ExportRequest) -> Result<PathBuf> {
    let directory = tokio::fs::canonicalize(&request.directory)
        .await
        .map_err(|error| AppError::Export(error.to_string()))?;
    if !directory.is_dir() {
        return Err(AppError::Export(
            "the selected export directory does not exist".into(),
        ));
    }
    let filename = safe_export_filename(&request.filename, request.format)?;
    let path = directory.join(filename);
    if !path.starts_with(&directory) {
        return Err(AppError::Export(
            "the export path is outside the selected directory".into(),
        ));
    }

    let document = SessionDocument {
        metadata: SessionMetadata {
            event_count: request.events.len(),
            ..request.metadata
        },
        events: request.events,
    };
    let bytes = match request.format {
        ExportFormat::Json => serde_json::to_vec_pretty(&document),
        ExportFormat::Jsonl => encode_jsonl(&document),
    }
    .map_err(|error| AppError::Export(error.to_string()))?;

    tokio::fs::write(&path, bytes)
        .await
        .map_err(|error| AppError::Export(error.to_string()))?;
    Ok(path)
}

pub async fn open(path: &str) -> Result<SessionDocument> {
    let path = Path::new(path);
    let metadata = tokio::fs::metadata(path)
        .await
        .map_err(|error| AppError::InvalidSession(error.to_string()))?;
    if !metadata.is_file() || metadata.len() > MAX_IMPORT_BYTES {
        return Err(AppError::InvalidSession(
            "session must be a file smaller than 128 MiB".into(),
        ));
    }
    let bytes = tokio::fs::read(path)
        .await
        .map_err(|error| AppError::InvalidSession(error.to_string()))?;
    match path.extension().and_then(|extension| extension.to_str()) {
        Some("json") => serde_json::from_slice(&bytes)
            .map_err(|error| AppError::InvalidSession(error.to_string())),
        Some("jsonl") => decode_jsonl(&bytes),
        _ => Err(AppError::InvalidSession(
            "only .json and .jsonl session files are supported".into(),
        )),
    }
}

fn safe_export_filename(input: &str, format: ExportFormat) -> Result<String> {
    let path = Path::new(input);
    if path.is_absolute()
        || path.components().count() != 1
        || !matches!(path.components().next(), Some(Component::Normal(_)))
    {
        return Err(AppError::Export("the export filename is not safe".into()));
    }
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or_default();
    let mut sanitized = String::new();
    for character in stem.chars() {
        let safe = if character.is_ascii_alphanumeric() || character == '_' {
            character
        } else {
            '-'
        };
        if safe != '-' || !sanitized.ends_with('-') {
            sanitized.push(safe);
        }
        if sanitized.len() == 96 {
            break;
        }
    }
    let sanitized = sanitized.trim_matches('-').to_owned();
    if sanitized.is_empty() {
        return Err(AppError::Export("the export filename is empty".into()));
    }
    Ok(format!("{sanitized}.{}", format.extension()))
}

fn encode_jsonl(document: &SessionDocument) -> serde_json::Result<Vec<u8>> {
    let mut output = Vec::new();
    serde_json::to_writer(
        &mut output,
        &serde_json::json!({ "type": "metadata", "metadata": document.metadata }),
    )?;
    output.push(b'\n');
    for event in &document.events {
        serde_json::to_writer(
            &mut output,
            &serde_json::json!({ "type": "event", "event": event }),
        )?;
        output.push(b'\n');
    }
    Ok(output)
}

fn decode_jsonl(bytes: &[u8]) -> Result<SessionDocument> {
    let text =
        std::str::from_utf8(bytes).map_err(|error| AppError::InvalidSession(error.to_string()))?;
    let mut metadata = None;
    let mut events = Vec::new();
    for (index, line) in text.lines().enumerate() {
        if line.trim().is_empty() {
            continue;
        }
        let value: Value = serde_json::from_str(line)
            .map_err(|error| AppError::InvalidSession(format!("line {}: {error}", index + 1)))?;
        match value.get("type").and_then(Value::as_str) {
            Some("metadata") => {
                metadata = Some(
                    serde_json::from_value(value.get("metadata").cloned().ok_or_else(|| {
                        AppError::InvalidSession("metadata record is missing its value".into())
                    })?)
                    .map_err(|error| AppError::InvalidSession(error.to_string()))?,
                );
            }
            Some("event") => events.push(
                serde_json::from_value(value.get("event").cloned().ok_or_else(|| {
                    AppError::InvalidSession("event record is missing its value".into())
                })?)
                .map_err(|error| AppError::InvalidSession(error.to_string()))?,
            ),
            _ => {
                return Err(AppError::InvalidSession(format!(
                    "line {} has an unknown record type",
                    index + 1
                )))
            }
        }
    }
    let metadata =
        metadata.ok_or_else(|| AppError::InvalidSession("metadata record is missing".into()))?;
    Ok(SessionDocument { metadata, events })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_export_filenames_and_forces_extension() {
        assert_eq!(
            safe_export_filename("my trace (demo).txt", ExportFormat::Json).unwrap(),
            "my-trace-demo.json"
        );
        assert!(safe_export_filename("../secret", ExportFormat::Json).is_err());
        assert!(safe_export_filename("/tmp/trace", ExportFormat::Jsonl).is_err());
        assert!(safe_export_filename("...", ExportFormat::Json).is_err());
    }

    #[tokio::test]
    async fn exports_and_opens_json_and_jsonl_sessions() {
        let sample: SessionDocument = serde_json::from_str(include_str!(
            "../../../sample-traces/synthetic-session.json"
        ))
        .unwrap();
        assert_eq!(sample.events.len(), 6);
        let directory = tempfile::tempdir().unwrap();

        for format in [ExportFormat::Json, ExportFormat::Jsonl] {
            let path = export(ExportRequest {
                directory: directory.path().to_string_lossy().into_owned(),
                filename: "round trip.capture".into(),
                format,
                metadata: sample.metadata.clone(),
                events: sample.events.clone(),
            })
            .await
            .unwrap();
            let opened = open(path.to_str().unwrap()).await.unwrap();
            assert_eq!(opened.events.len(), sample.events.len());
            assert_eq!(opened.metadata.event_count, sample.events.len());
            assert_eq!(opened.events[3].errno.as_deref(), Some("ECONNREFUSED"));
        }
    }
}
