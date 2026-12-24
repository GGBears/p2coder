# Security policy

## Supported versions

Security fixes are provided for the current `1.0.x` line of p2coder on the DSH
version declared in `package.json` (`^0.3.0-rc.3`, tested on 0.3.0-rc.3).
Older DSH lines are outside the supported range and are rejected by the
official installation gate.

## Reporting a vulnerability

Please report suspected vulnerabilities **privately** through the repository’s
GitHub **Security → Report a vulnerability** page. Do not open a public issue,
attach secrets, or include personal session logs.

Include the affected version, reproduction steps, impact, and a minimal
description. Maintainers will acknowledge the report and coordinate a fix and
disclosure through the private advisory when possible.

## Security model and data

- Pause state is stored locally at `~/.dsh/task-control/<sessionId>.json`.
  It contains a session id, pause mode/status, timestamps, and optional
  turn/step coordinates. It does **not** store prompts, model output, or tool
  arguments.
- `GET /p2coder/state?sessionId=...` is read-only and uses the WebServer’s
  normal authenticated access policy. Session ids are validated against a
  conservative character allowlist before any file path is built.
- State writes use a temporary file plus rename in the task-control directory.
- `force`, and `safe stop` during active reasoning, cancel live work through
  DSH’s public Agent API. They can interrupt tools with external side effects;
  treat that as expected behavior, not a vulnerability. `safe wait` never
  interrupts an already running tool.
- The plugin has no network destinations, telemetry, dependencies, install
  scripts, or build-time code generation.

Please also report if you find a way to make the state endpoint read outside
the task-control directory or bypass the WebServer authentication policy.
