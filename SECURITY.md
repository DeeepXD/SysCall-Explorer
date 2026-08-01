# Security policy

## Reporting a vulnerability

Do not publish exploit details in a public issue. Until a dedicated security contact is established for the hosted repository, use GitHub’s private vulnerability reporting feature. Include affected versions, reproduction steps using non-sensitive sample data, impact, and any suggested mitigation. Maintainers should acknowledge a complete report within seven days; this is a response target, not a paid support guarantee.

## Privacy model

Syscall traces can expose filenames, file contents passed to reads/writes, network endpoints, environment fragments, memory addresses, credentials supplied to local programs, and process command lines. Treat every real trace session as sensitive.

The application is local-first:

- no analytics or telemetry
- no runtime network requests or cloud services
- no external AI service
- no automatic upload or update check
- no automatic root request or security-policy change
- no full syscall arguments in normal application logs

Data leaves memory only when the user explicitly exports a session. Opening and exporting use an explicit native file dialog. Export filenames are reduced to a safe single component, and imports are limited to JSON/JSONL files no larger than 128 MiB. The application cannot determine whether a selected trace is safe to share.

## Trust boundaries

`/proc`, `strace` output, and imported session files are untrusted inputs. Parsing failure must preserve raw data or return a safe error, not panic. The `strace` command uses a fixed executable and structured arguments with a numeric PID; no untrusted string enters a shell command. Tauri’s content security policy restricts content and connections to the local application boundary.

The application inherits the privileges of the user who launches it. Linux ptrace restrictions are security boundaries, not setup problems to bypass silently. Running the complete GUI as root is discouraged. Relaxing Yama policy or granting `CAP_SYS_PTRACE` increases system-wide exposure and is an administrator decision outside the application.

## Supported versions

The project is pre-1.0. Security fixes target the latest released version and the default branch. Older snapshots are not maintained.

## Dependency and release practices

CI checks TypeScript, tests, builds, Rust formatting, Clippy, and Rust tests. Dependabot proposes dependency updates. Release artifacts should be produced from reviewed tags; reproducible release signing is a future milestone and is not currently claimed.
