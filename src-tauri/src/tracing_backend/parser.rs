use regex::Regex;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, sync::LazyLock};

static PREFIX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:\[pid\s+(\d+)\]\s+|(\d+)\s+)?(\d+\.\d+)\s+(.*)$")
        .expect("valid trace prefix regex")
});
static DURATION: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\s+<([0-9.]+)>$").expect("valid duration regex"));
static RESUMED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^<\.\.\.\s+([A-Za-z0-9_]+)\s+resumed>(.*)$").expect("valid resumed regex")
});

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EventCategory {
    File,
    Network,
    Process,
    Memory,
    Signal,
    Time,
    Security,
    Other,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyscallEvent {
    pub id: String,
    pub session_id: String,
    pub pid: u32,
    pub thread_id: u32,
    pub process_name: String,
    pub timestamp: Option<f64>,
    pub duration: Option<f64>,
    pub syscall_name: String,
    pub arguments: String,
    pub result: Option<String>,
    pub errno: Option<String>,
    pub category: EventCategory,
    pub raw_line: String,
}

#[derive(Debug)]
struct PartialCall {
    timestamp: Option<f64>,
    body: String,
    raw_line: String,
}

pub struct TraceParser {
    session_id: String,
    default_pid: u32,
    process_name: String,
    next_id: u64,
    unfinished: HashMap<u32, PartialCall>,
}

impl TraceParser {
    pub fn new(session_id: String, default_pid: u32, process_name: String) -> Self {
        Self {
            session_id,
            default_pid,
            process_name,
            next_id: 1,
            unfinished: HashMap::new(),
        }
    }

    pub fn parse_line(&mut self, raw_line: &str) -> Option<SyscallEvent> {
        let raw_line = raw_line.trim_end_matches(['\r', '\n']);
        let (thread_id, timestamp, body) = parse_prefix(raw_line, self.default_pid);

        if body.ends_with("<unfinished ...>") {
            let partial_body = body
                .strip_suffix("<unfinished ...>")
                .unwrap_or(body)
                .trim_end()
                .to_owned();
            self.unfinished.insert(
                thread_id,
                PartialCall {
                    timestamp,
                    body: partial_body,
                    raw_line: raw_line.to_owned(),
                },
            );
            return None;
        }

        if let Some(captures) = RESUMED.captures(body) {
            let syscall = captures
                .get(1)
                .map(|value| value.as_str())
                .unwrap_or("unknown");
            let suffix = captures
                .get(2)
                .map(|value| value.as_str())
                .unwrap_or_default();
            if let Some(partial) = self.unfinished.remove(&thread_id) {
                let separator = if partial.body.ends_with(',') && !suffix.starts_with(' ') {
                    " "
                } else {
                    ""
                };
                let reconstructed = format!("{}{separator}{}", partial.body, suffix);
                let combined_raw = format!("{}\n{}", partial.raw_line, raw_line);
                return Some(self.parse_body(
                    thread_id,
                    partial.timestamp.or(timestamp),
                    &reconstructed,
                    &combined_raw,
                ));
            }
            return Some(self.unknown_event(thread_id, timestamp, raw_line, syscall));
        }

        if body.starts_with("--- ") && body.ends_with(" ---") {
            let signal = body
                .trim_start_matches("--- ")
                .split_ascii_whitespace()
                .next()
                .unwrap_or("signal");
            return Some(self.event(
                thread_id,
                timestamp,
                None,
                signal,
                body,
                None,
                None,
                EventCategory::Signal,
                raw_line,
            ));
        }

        if body.starts_with("+++ exited with") || body.starts_with("+++ killed by") {
            return Some(self.event(
                thread_id,
                timestamp,
                None,
                "exit",
                body,
                None,
                None,
                EventCategory::Process,
                raw_line,
            ));
        }

        Some(self.parse_body(thread_id, timestamp, body, raw_line))
    }

    #[allow(clippy::too_many_arguments)]
    fn event(
        &mut self,
        thread_id: u32,
        timestamp: Option<f64>,
        duration: Option<f64>,
        syscall_name: &str,
        arguments: &str,
        result: Option<String>,
        errno: Option<String>,
        category: EventCategory,
        raw_line: &str,
    ) -> SyscallEvent {
        let event = SyscallEvent {
            id: format!("{}:{}", self.session_id, self.next_id),
            session_id: self.session_id.clone(),
            pid: self.default_pid,
            thread_id,
            process_name: self.process_name.clone(),
            timestamp,
            duration,
            syscall_name: syscall_name.to_owned(),
            arguments: arguments.to_owned(),
            result,
            errno,
            category,
            raw_line: raw_line.to_owned(),
        };
        self.next_id += 1;
        event
    }

    fn parse_body(
        &mut self,
        thread_id: u32,
        timestamp: Option<f64>,
        body: &str,
        raw_line: &str,
    ) -> SyscallEvent {
        let (without_duration, duration) = extract_duration(body);
        let Some(open_paren) = without_duration.find('(') else {
            return self.unknown_event(thread_id, timestamp, raw_line, "unknown");
        };
        let Some(result_separator) = without_duration.rfind(") = ") else {
            return self.unknown_event(thread_id, timestamp, raw_line, "unknown");
        };
        if result_separator <= open_paren {
            return self.unknown_event(thread_id, timestamp, raw_line, "unknown");
        }

        let syscall_name = without_duration[..open_paren].trim();
        if syscall_name.is_empty()
            || !syscall_name
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || character == '_')
        {
            return self.unknown_event(thread_id, timestamp, raw_line, "unknown");
        }
        let arguments = &without_duration[open_paren + 1..result_separator];
        let result = without_duration[result_separator + 4..].trim().to_owned();
        let errno = extract_errno(&result);
        self.event(
            thread_id,
            timestamp,
            duration,
            syscall_name,
            arguments,
            Some(result),
            errno,
            classify_syscall(syscall_name),
            raw_line,
        )
    }

    fn unknown_event(
        &mut self,
        thread_id: u32,
        timestamp: Option<f64>,
        raw_line: &str,
        label: &str,
    ) -> SyscallEvent {
        self.event(
            thread_id,
            timestamp,
            None,
            label,
            raw_line,
            None,
            None,
            EventCategory::Other,
            raw_line,
        )
    }
}

fn parse_prefix(line: &str, default_pid: u32) -> (u32, Option<f64>, &str) {
    let Some(captures) = PREFIX.captures(line) else {
        return (default_pid, None, line);
    };
    let thread_id = captures
        .get(1)
        .or_else(|| captures.get(2))
        .and_then(|value| value.as_str().parse::<u32>().ok())
        .unwrap_or(default_pid);
    let timestamp = captures
        .get(3)
        .and_then(|value| value.as_str().parse::<f64>().ok());
    let body = captures.get(4).map(|value| value.as_str()).unwrap_or(line);
    (thread_id, timestamp, body)
}

fn extract_duration(body: &str) -> (&str, Option<f64>) {
    let Some(captures) = DURATION.captures(body) else {
        return (body, None);
    };
    let full = captures
        .get(0)
        .expect("duration match includes full capture");
    let duration = captures
        .get(1)
        .and_then(|value| value.as_str().parse::<f64>().ok());
    (&body[..full.start()], duration)
}

fn extract_errno(result: &str) -> Option<String> {
    let mut parts = result.split_ascii_whitespace();
    if parts.next()? != "-1" {
        return None;
    }
    let errno = parts.next()?;
    errno
        .chars()
        .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit())
        .then(|| errno.to_owned())
}

pub fn classify_syscall(name: &str) -> EventCategory {
    match name {
        "open" | "openat" | "openat2" | "creat" | "read" | "readv" | "pread64" | "write"
        | "writev" | "pwrite64" | "close" | "stat" | "fstat" | "lstat" | "newfstatat" | "statx"
        | "access" | "faccessat" | "unlink" | "unlinkat" | "rename" | "renameat" | "getdents"
        | "getdents64" | "lseek" | "fsync" | "fdatasync" => EventCategory::File,
        "socket" | "socketpair" | "connect" | "bind" | "listen" | "accept" | "accept4"
        | "sendto" | "sendmsg" | "sendmmsg" | "recvfrom" | "recvmsg" | "recvmmsg" | "shutdown"
        | "getsockname" | "getpeername" | "setsockopt" | "getsockopt" | "poll" | "ppoll"
        | "select" | "pselect6" | "epoll_wait" | "epoll_pwait" | "epoll_ctl" | "epoll_create"
        | "epoll_create1" => EventCategory::Network,
        "execve" | "execveat" | "clone" | "clone3" | "fork" | "vfork" | "wait4" | "waitid"
        | "getpid" | "getppid" | "gettid" | "set_tid_address" | "exit" | "exit_group" => {
            EventCategory::Process
        }
        "mmap" | "mmap2" | "munmap" | "mprotect" | "brk" | "mremap" | "madvise" | "mlock"
        | "munlock" => EventCategory::Memory,
        "kill" | "tkill" | "tgkill" | "rt_sigaction" | "rt_sigprocmask" | "rt_sigreturn"
        | "signalfd" | "signalfd4" => EventCategory::Signal,
        "clock_gettime" | "clock_nanosleep" | "nanosleep" | "gettimeofday" | "timerfd_create"
        | "timerfd_settime" => EventCategory::Time,
        "ptrace" | "seccomp" | "capget" | "capset" | "setuid" | "setgid" | "setresuid"
        | "setresgid" | "prctl" => EventCategory::Security,
        _ => EventCategory::Other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parser() -> TraceParser {
        TraceParser::new("session".into(), 412, "demo".into())
    }

    #[test]
    fn parses_successful_syscall_with_timestamp_and_duration() {
        let event = parser()
            .parse_line("1722500000.123456 openat(AT_FDCWD, \"/tmp/a\", O_RDONLY) = 3 <0.000021>")
            .unwrap();
        assert_eq!(event.syscall_name, "openat");
        assert_eq!(event.result.as_deref(), Some("3"));
        assert_eq!(event.timestamp, Some(1722500000.123456));
        assert_eq!(event.duration, Some(0.000021));
        assert_eq!(event.category, EventCategory::File);
    }

    #[test]
    fn parses_failed_syscall_and_errno() {
        let event = parser()
            .parse_line("1722500000.0 access(\"/root/secret\", R_OK) = -1 EACCES (Permission denied) <0.0001>")
            .unwrap();
        assert_eq!(
            event.result.as_deref(),
            Some("-1 EACCES (Permission denied)")
        );
        assert_eq!(event.errno.as_deref(), Some("EACCES"));
    }

    #[test]
    fn extracts_child_pid() {
        let event = parser()
            .parse_line("[pid 991] 1722500000.0 write(1, \"ok\", 2) = 2 <0.0001>")
            .unwrap();
        assert_eq!(event.pid, 412);
        assert_eq!(event.thread_id, 991);
    }

    #[test]
    fn joins_unfinished_and_resumed_calls() {
        let mut parser = parser();
        assert!(parser
            .parse_line("[pid 991] 1722500000.0 read(3,  <unfinished ...>")
            .is_none());
        let event = parser
            .parse_line("[pid 991] 1722500000.1 <... read resumed>\"ok\", 2) = 2 <0.1000>")
            .unwrap();
        assert_eq!(event.syscall_name, "read");
        assert_eq!(event.arguments, "3, \"ok\", 2");
        assert!(event.raw_line.contains('\n'));
    }

    #[test]
    fn parses_signal_and_process_exit() {
        let mut parser = parser();
        let signal = parser
            .parse_line("1722500000.0 --- SIGTERM {si_signo=SIGTERM} ---")
            .unwrap();
        let exit = parser
            .parse_line("1722500000.1 +++ exited with 0 +++")
            .unwrap();
        assert_eq!(signal.category, EventCategory::Signal);
        assert_eq!(signal.syscall_name, "SIGTERM");
        assert_eq!(exit.category, EventCategory::Process);
    }

    #[test]
    fn preserves_unknown_lines() {
        let line = "strace: Process 412 detached";
        let event = parser().parse_line(line).unwrap();
        assert_eq!(event.syscall_name, "unknown");
        assert_eq!(event.raw_line, line);
        assert_eq!(event.category, EventCategory::Other);
    }

    #[test]
    fn classifies_representative_calls() {
        assert_eq!(classify_syscall("connect"), EventCategory::Network);
        assert_eq!(classify_syscall("clone"), EventCategory::Process);
        assert_eq!(classify_syscall("mprotect"), EventCategory::Memory);
        assert_eq!(classify_syscall("futex"), EventCategory::Other);
        assert_eq!(classify_syscall("seccomp"), EventCategory::Security);
    }
}
