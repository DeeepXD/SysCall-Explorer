## Summary

Explain the user-visible behavior and why the change belongs in this project.

## Verification

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `cargo fmt --manifest-path src-tauri/Cargo.toml --check`
- [ ] `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml`

## Safety and compatibility

- [ ] I reviewed traced/exported data for privacy concerns.
- [ ] I documented permission, Linux distribution, or session-format changes.
- [ ] I added behavior-focused tests where practical.
- [ ] This change does not add telemetry, a runtime network dependency, shell construction, or silent privilege changes.
