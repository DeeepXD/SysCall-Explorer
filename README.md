# SysCall Explorer

SysCall Explorer is a Linux desktop application for watching and inspecting the system calls made by a running process—think Wireshark’s event-oriented workflow, applied to `strace`.

## Demo

The MVP is usable end to end:

1. Start the desktop application.
2. Search the live `/proc` process list and select a PID.
3. Select **Start trace** and exercise the target process.
4. Filter the virtualized timeline, select an event, and inspect its complete raw line.
5. Export the capture as JSON or JSONL, or open [the synthetic sample session](sample-traces/synthetic-session.json) without tracing a process.

The interface uses a dense developer-tool layout: processes at left, filters and a live timeline at right, and the selected event’s structured and raw data below. No charts, activity scores, or synthetic runtime data are shown.

## Project status

**Early MVP (0.1.0).** Process discovery, `strace` attachment, live event delivery, filtering, bounded retention, inspection, pause/resume delivery, and JSON/JSONL session files are implemented. The project targets Linux only and has not been extensively tested yet. Packaging and behavior across a wider distribution matrix still need field testing.

## Features

- Real Linux process discovery from `/proc`, including PID, name, executable, command line, user, sampled CPU usage, memory, and status
- Real `strace -f -ttt -T` attachment with structured process arguments
- Stateful parsing for completed, failed, unfinished/resumed, signal, exit, and unknown lines
- Backend syscall classification across file, network, process, memory, signal, time, security, and other activity
- Bounded 2,048-event backend queue and configurable 10,000-event UI retention
- Virtualized live event table with category, syscall, PID/TID, and text filters
- Pause/resume of event delivery without deliberately freezing the traced process
- Local JSON and JSONL export/import with metadata
- No analytics, telemetry, network requests, cloud service, or privilege prompt

## Why this exists

`strace` is exceptionally useful, but long terminal streams are difficult to navigate while diagnosing a process. SysCall Explorer gives those streams a durable event model, fast filtering, categories, inspection, and session files while keeping the tracing mechanism honest and visible.

## How it works

```text
/proc process discovery
        ↓ select PID
strace subprocess (stderr pipe)
        ↓
stateful Rust parser + classifier
        ↓
bounded Tokio channel (2,048)
        ↓
Tauri events
        ↓
Zustand live state (latest 10,000)
        ↓
virtualized React timeline
```

The backend invokes `strace` directly—never through a shell—with `-f`, epoch timestamps, syscall durations, a 256-byte string limit, and a selected numeric PID. Unknown output remains visible with its raw line.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the module boundaries and session lifecycle.

## Requirements

- Linux with a desktop session
- Node.js 20 or newer and npm
- Stable Rust 1.82 or newer
- `strace`
- Tauri 2 Linux development libraries

Debian/Ubuntu development packages:

```bash
sudo apt install strace libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf build-essential curl
```

Equivalent package names vary by distribution. The application reports a clear error if `strace` is missing.

## Linux permissions

Attaching a tracer is controlled by normal Unix ownership rules, Linux capabilities, container boundaries, and security modules such as Yama. SysCall Explorer never asks for root access and never changes these policies.

Check the Yama policy with:

```bash
cat /proc/sys/kernel/yama/ptrace_scope
```

On distributions where the value is `1` or higher, attaching to an unrelated same-user process may be denied. Prefer tracing a disposable process in a development environment. Temporarily setting `ptrace_scope` to `0` permits broader same-user attachment but weakens a system-wide security boundary; understand and restore the policy after testing. Running the entire desktop application as root or assigning broad capabilities to `strace` is not recommended.

The selected process can also exit between discovery and attachment. That race is expected and appears as a user-facing error.

## Development setup

```bash
npm install
npm run tauri dev
```

The frontend-only development server is available with `npm run dev`, but process and trace commands require the Tauri host.

## Build

Build the frontend:

```bash
npm run build
```

Build platform packages through Tauri:

```bash
npm run tauri build
```

The verified bundle target is a Debian package. An AppImage target is intentionally not enabled yet: the current upstream `linuxdeploy` tool fails on newer distributions that use RELR ELF sections, so claiming a portable AppImage would be misleading.

## Run

```bash
npm run tauri dev
```

Select a process that your user is permitted to trace. Live events begin after `strace` attaches. **Pause** suppresses delivery and increments the dropped/suppressed counter; it does not send `SIGSTOP` to `strace`, because stopping a ptrace tracer can unintentionally stall its tracee. **Stop** terminates and waits for the tracer subprocess.

Use `Ctrl+F` to focus event search. The process list refreshes every two seconds without clearing a still-valid selection.

## Permission troubleshooting

- **Operation not permitted:** inspect `ptrace_scope`, confirm that the target belongs to your user, and check container or sandbox restrictions.
- **Process exited:** refresh and select a still-running process.
- **Missing strace:** install the distribution’s `strace` package and restart the application.
- **No events:** interact with the target, clear restrictive filters, and confirm that the trace status says **Tracing**.
- **Flatpak/Snap/container use:** ptrace and host `/proc` visibility may be intentionally restricted; this MVP does not ship a sandbox policy workaround.

## Session formats

JSON stores one document with `metadata` and `events`. JSONL stores one metadata record followed by one record per event, which is easier to stream through command-line tools. Metadata includes the application version, start/end time, selected process snapshot, backend, retained event count, and active filters.

Exports contain syscall arguments, paths, addresses, process command lines, and other potentially sensitive local data. Review a session before sharing it. Export filenames are sanitized, path components are rejected, and files are written only to a directory chosen by the user. Imports are limited to 128 MiB.

## Privacy and security

All capture and processing is local. There is no telemetry, analytics, remote API, automatic upload, or automatic privilege escalation. Normal application logs record session and PID lifecycle information but do not record full syscall arguments. See [SECURITY.md](SECURITY.md) for the threat model and reporting guidance.

## `strace` backend limitations

- ptrace policy commonly prevents attaching to arbitrary desktop processes.
- Tracing adds overhead and can change timing-sensitive behavior.
- `-f` follows children where `strace` and kernel policy allow it, but process attribution currently uses a root PID plus thread/child IDs rather than a complete descendant process tree.
- The parser intentionally covers useful common forms, not every architecture-specific `strace` representation.
- Paused delivery discards new events; it is not a lossless pause.
- A very noisy process can exceed the bounded queue or UI retention limit; counters make loss visible.
- A process can exit before or during attachment.

## eBPF roadmap

Aya/eBPF is the next tracing-backend milestone, not an implemented feature. The Rust `TraceBackend` trait isolates lifecycle and output ownership so a future backend can emit the same `SyscallEvent` model. The roadmap includes capability detection, tracepoint-based collection, kernel/user-space filtering, loss counters, and explicit fallback to `strace`. eBPF will not silently replace or masquerade as the current backend.

## Testing

```bash
npm run typecheck
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

Rust tests cover parsing, timestamps, PID/TID extraction, errno, resumed calls, signals, exits, classification, unknown lines, safe export filenames, and bounded queue behavior. Frontend tests cover combined filters, category selection, formatting, and retention.

## Contributing

Issues and focused pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing the parser or adding a tracing backend. Security-sensitive reports should follow [SECURITY.md](SECURITY.md).

## License

SysCall Explorer is released under the [MIT License](LICENSE).
