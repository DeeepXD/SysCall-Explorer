# Architecture

SysCall Explorer is one local Linux desktop process with a Tauri boundary between a React interface and a Rust tracing service. The MVP keeps backend ownership explicit: the frontend chooses intent and presentation; Rust owns OS access, parsing, classification, subprocess lifecycle, and file serialization.

## Frontend/backend boundary

Tauri commands are request/response operations:

- `list_processes`
- `start_trace`
- `stop_trace`
- `set_trace_paused`
- `export_session`
- `open_session`

Live data uses `trace://event`, `trace://status`, and `trace://dropped` events. Rust and TypeScript use the same camel-cased domain shape. Backend errors serialize only a stable code and safe user-facing message; Rust debug values are not sent to the UI.

The frontend is separated into process, tracing, filter, and session operations. Zustand stores contain predictable local state; pure filtering, formatting, and retention code is independently tested. `@tanstack/react-virtual` ensures the table mounts only visible rows.

## Tracing backend interface

`TraceBackend` owns backend-specific startup and shutdown:

```rust
#[async_trait]
pub trait TraceBackend: Send + Sync {
    fn name(&self) -> &'static str;
    async fn start(&self, request: &TraceRequest) -> Result<SpawnedTrace>;
    async fn stop(&self, child: &mut Child) -> Result<()>;
}
```

`StraceBackend` is the only implementation. It validates the PID, invokes `strace` through structured arguments, pipes stderr, sets `kill_on_drop`, and explicitly kills and waits on stop. `TraceManager` is backend-agnostic session orchestration.

## Process discovery

`ProcessService` scans numeric `/proc` entries and treats every file as fallible because processes can disappear during the scan. It reads `stat`, `status`, `cmdline`, and `exe`, and maps UIDs through `/etc/passwd`. CPU usage is derived from the difference between per-process clock ticks across refreshes. No process handle is assumed to remain valid after a snapshot.

## Event pipeline and backpressure

```text
strace stderr
  → Tokio line reader
  → stateful TraceParser
  → Rust syscall classifier
  → mpsc::channel(2,048), using try_send
  → Tauri event emitter
  → Zustand store, newest 10,000 events
  → filtered virtualized rows
```

The parser task never waits for a full event queue. `try_send` drops excess events and increments an atomic counter, which is delivered to the UI. Pausing uses the same visible accounting path and deliberately suppresses delivery rather than stopping the ptrace tracer. UI retention evicts the oldest event and adds to the displayed loss count. The two limits are constants near their owners and are easy to tune.

## Parser design

The parser first removes optional child/TID and epoch timestamp prefixes. Unfinished calls are keyed by TID and joined when a matching resumed line arrives. Complete calls are separated using the final `) = ` boundary, after which duration and errno are extracted. Signal and exit lines have dedicated domain representations. Unknown or unmatched lines become `other` events containing the complete raw text.

Classification is a Rust function over syscall names, not frontend substring matching. Categories are intentionally broad and unit-tested. An unknown syscall remains valid and falls into `other`.

## Session lifecycle

The MVP permits one active trace. `start_trace` snapshots the selected process, starts the backend, creates cancellation and pause state, then starts reader and emitter tasks. Natural EOF waits for the child and reports an ended status. Explicit stop removes the active session, cancels tasks, kills and waits for `strace`, and joins task handles. Dropping the process handle is also protected by Tokio’s `kill_on_drop` behavior.

An exported session contains only retained events, a process snapshot, backend name, timestamps, version, and filter snapshot. JSONL uses a tagged metadata record followed by tagged event records. Files are opened only on explicit user selection, capped at 128 MiB, and decoded in Rust.

## Future Aya/eBPF integration

An Aya backend should implement the same lifecycle boundary while replacing `SpawnedTrace` with a backend-neutral event source; that small interface refinement is intentionally deferred until a second implementation proves the required shape. The shared `SyscallEvent`, category rules, bounded output contract, status events, and session serializer can remain unchanged.

The eBPF backend will need explicit checks for kernel BTF, tracepoint availability, memlock/capability policy, program unload, per-CPU buffer loss, and argument-collection privacy. Backend choice and fallback must be visible to the user. It must not be presented as available until these paths have integration coverage.
