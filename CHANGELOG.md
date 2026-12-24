# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-24

### Added

- Persistent **Pause**, **Resume**, and **Cancel** controls in the DSH Web composer.
- `safe wait`, `safe stop`, and `force` pause modes.
- `/pause`, `/resume`, `/cancel`, and `/p2coder` commands.
- A next-step gate that resumes from the committed session log without replaying completed steps.
- Atomic pause-state files under `~/.dsh/task-control/`, including recovery after a DSH restart.
- A read-only authenticated state endpoint for live button and status updates.
- English, Russian, and Chinese UI and plugin metadata.
- Regression tests for the controller and package validation.
- GitHub workflow, issue forms, contribution guide, security policy, and release checklist.
