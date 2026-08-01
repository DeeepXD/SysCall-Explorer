# Contributing

SysCall Explorer favors small, behavior-backed changes over broad scaffolding. Open an issue before a large parser, domain-model, or interface change so its compatibility and privacy impact can be discussed.

## Prerequisites and setup

Use Linux, Node.js 20+, npm, stable Rust 1.82+, `strace`, and the Tauri 2 system libraries listed in the README.

```bash
cd syscall-explorer
npm install
npm run tauri dev
```

## Code style

- Keep TypeScript strict and do not introduce `any`.
- Run Prettier-compatible formatting for frontend files and `cargo fmt` for Rust.
- Keep OS interaction and syscall classification in Rust.
- Treat `/proc` and trace input as ephemeral, untrusted data.
- Avoid logging syscall arguments, exported content, or command lines.
- Prefer focused modules and pure tested functions over framework layers.
- Do not add telemetry, remote dependencies at runtime, or automatic privilege changes.

## Checks

Run before requesting review:

```bash
npm run typecheck
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

Add tests that demonstrate the behavior being changed. Parser fixtures should be minimal and anonymized.

## Pull requests

Keep a pull request to one coherent change. Explain user-visible behavior, security/privacy consequences, verification, and distribution assumptions. Update documentation and `CHANGELOG.md` when behavior changes. Do not mix generated cleanup or dependency churn into a feature unless required.

## Add a tracing backend

1. Implement `TraceBackend` under `src-tauri/src/tracing_backend`.
2. Define dependency and permission detection with actionable errors.
3. Produce the existing typed event/status contract and preserve loss accounting.
4. Guarantee cancellation, unload/child cleanup, and no orphaned resources.
5. Add parser/decoder and lifecycle tests, including noisy input and target exit.
6. Expose backend identity in session metadata and the UI.
7. Document security, performance, kernel, and distribution constraints without claiming automatic fallback before it exists.

A second backend may justify generalizing `SpawnedTrace`; make that change from concrete requirements rather than predicting an abstraction.

## Add a syscall category mapping

Update `classify_syscall` in `src-tauri/src/tracing_backend/parser.rs`. Add a representative assertion to its classification test. If introducing a new category, update both Rust and TypeScript enums, UI colors/controls, sample data, serialization compatibility notes, and documentation.
