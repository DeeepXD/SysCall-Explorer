use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, path::Path, sync::Mutex, time::Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub executable_path: Option<String>,
    pub command_line: Option<String>,
    pub user: Option<String>,
    pub cpu_usage: f32,
    pub memory_bytes: u64,
    pub status: String,
}

#[derive(Debug, Clone, Copy)]
struct CpuSample {
    ticks: u64,
    captured_at: Instant,
}

#[derive(Default)]
pub struct ProcessService {
    cpu_samples: Mutex<HashMap<u32, CpuSample>>,
}

impl ProcessService {
    pub fn list(&self) -> Result<Vec<ProcessInfo>> {
        let users = read_users();
        let mut samples = self
            .cpu_samples
            .lock()
            .map_err(|_| AppError::Io(std::io::Error::other("process snapshot lock poisoned")))?;
        let now = Instant::now();
        let clock_ticks = unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as f64;
        let mut processes = Vec::new();
        let entries = fs::read_dir("/proc")?;

        for entry in entries.flatten() {
            let Some(pid) = entry
                .file_name()
                .to_str()
                .and_then(|name| name.parse::<u32>().ok())
            else {
                continue;
            };
            if let Some(process) = read_process(pid, &users, &mut samples, now, clock_ticks) {
                processes.push(process);
            }
        }

        samples.retain(|pid, _| processes.iter().any(|process| process.pid == *pid));
        processes.sort_unstable_by(|left, right| {
            right
                .cpu_usage
                .total_cmp(&left.cpu_usage)
                .then_with(|| left.name.cmp(&right.name))
                .then_with(|| left.pid.cmp(&right.pid))
        });
        Ok(processes)
    }

    pub fn find(&self, pid: u32) -> Result<ProcessInfo> {
        self.list()?
            .into_iter()
            .find(|process| process.pid == pid)
            .ok_or(AppError::InvalidPid(pid))
    }
}

fn read_process(
    pid: u32,
    users: &HashMap<u32, String>,
    samples: &mut HashMap<u32, CpuSample>,
    now: Instant,
    clock_ticks: f64,
) -> Option<ProcessInfo> {
    let base = Path::new("/proc").join(pid.to_string());
    let stat = fs::read_to_string(base.join("stat")).ok()?;
    let close = stat.rfind(')')?;
    let name = stat.get(stat.find('(')? + 1..close)?.to_owned();
    let fields: Vec<&str> = stat.get(close + 2..)?.split_ascii_whitespace().collect();
    let state = *fields.first()?;
    let ticks = fields.get(11)?.parse::<u64>().ok()? + fields.get(12)?.parse::<u64>().ok()?;
    let rss_pages = fields.get(21)?.parse::<i64>().unwrap_or(0).max(0) as u64;
    let page_size = unsafe { libc::sysconf(libc::_SC_PAGESIZE) }.max(1) as u64;

    let cpu_usage = samples
        .get(&pid)
        .map(|previous| {
            let elapsed = now.duration_since(previous.captured_at).as_secs_f64();
            if elapsed > 0.0 {
                (((ticks.saturating_sub(previous.ticks)) as f64 / clock_ticks) / elapsed * 100.0)
                    as f32
            } else {
                0.0
            }
        })
        .unwrap_or(0.0);
    samples.insert(
        pid,
        CpuSample {
            ticks,
            captured_at: now,
        },
    );

    let status_text = fs::read_to_string(base.join("status")).unwrap_or_default();
    let uid = status_text.lines().find_map(|line| {
        line.strip_prefix("Uid:")?
            .split_ascii_whitespace()
            .next()?
            .parse::<u32>()
            .ok()
    });
    let executable_path = fs::read_link(base.join("exe"))
        .ok()
        .map(|path| path.to_string_lossy().into_owned());
    let command_line = fs::read(base.join("cmdline")).ok().and_then(|bytes| {
        let value = String::from_utf8_lossy(&bytes)
            .split('\0')
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        (!value.is_empty()).then_some(value)
    });

    Some(ProcessInfo {
        pid,
        name,
        executable_path,
        command_line,
        user: uid
            .and_then(|value| users.get(&value).cloned())
            .or_else(|| uid.map(|v| v.to_string())),
        cpu_usage: cpu_usage.clamp(0.0, 100_000.0),
        memory_bytes: rss_pages.saturating_mul(page_size),
        status: process_status(state).to_owned(),
    })
}

fn read_users() -> HashMap<u32, String> {
    fs::read_to_string("/etc/passwd")
        .unwrap_or_default()
        .lines()
        .filter_map(|line| {
            let fields: Vec<&str> = line.split(':').collect();
            Some((
                fields.get(2)?.parse::<u32>().ok()?,
                (*fields.first()?).to_owned(),
            ))
        })
        .collect()
}

fn process_status(code: &str) -> &'static str {
    match code {
        "R" => "Running",
        "S" => "Sleeping",
        "D" => "Disk sleep",
        "T" | "t" => "Stopped",
        "Z" => "Zombie",
        "X" | "x" => "Dead",
        "I" => "Idle",
        _ => "Unknown",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovers_the_current_process() {
        let service = ProcessService::default();
        let current = service.find(std::process::id()).unwrap();
        assert_eq!(current.pid, std::process::id());
        assert!(!current.name.is_empty());
        assert!(current.memory_bytes > 0);
    }
}
