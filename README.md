# p2coder

**Pause, resume, and cancel DSH Web tasks from the composer.**

**English** | [Русский](README.ru.md)

![p2coder controls in DSH Web while a task is paused in Safe wait mode](docs/screenshots/controls-paused.webp)

p2coder adds persistent task controls to DeepSeek Harness Web: a pause gate at
the next model-step boundary, explicit stop and cancel actions, and state that
survives a DSH restart. Completed work is not replayed: the plugin builds on
the public Agent API and the committed Session log.

## Features

- Three persistent composer buttons: **⏸ Pause**, **▶ Resume**, and **⏹ Cancel**.
- Three pause modes: `safe wait` (default), `safe stop`, and `force`.
- Slash commands: `/pause`, `/resume`, `/cancel`, `/p2coder`.
- Durable pause state in `~/.dsh/task-control/`.
- English, Russian, and Chinese interface strings and plugin metadata.
- No runtime dependencies, build step, telemetry, or external network requests.

## Requirements

- **DeepSeek Harness 0.3.0-rc.3** — tested and declared in `engines.dsh` as
  `^0.3.0-rc.3`.
- A DSH Web composition with the `webServer`, `commands`, and `agents`
  services. The default DSH Desktop profile used for verification qualifies.
- DSH 0.1.x, 0.2.x, and 0.4.x are outside the declared range and are rejected by
  the official compatibility gate. This is a separate implementation for the
  0.3 API, not a port of the older 0.1.x plugin that used the same name.
- Node.js 20 or newer is needed only for local development and tests. The
  runtime is provided by DSH.

## Install from source

1. Clone this repository or download its source tree.
2. In DSH open **Plugins → Add plugin** and select the local `p2coder` directory
   (the one containing `package.json`).
3. Make sure the `p2coder` switch is on. The controls appear beside the
   composer in an open session; refresh the page if needed.

There is no build step and no `npm install` step: the package has no
dependencies or install scripts.

## Usage

Three task buttons stay next to the composer:

| Button | What it does |
|---|---|
| **⏸ Pause** | Requests a pause in the selected mode. |
| **▶ Resume** | Lifts the pause and continues from the saved boundary. |
| **⏹ Cancel** | Aborts the task, clears the pause state, and drops queued input. |

Pause only starts when a task is running. While a pause is requested, clicking
**Pause** again can change its mode. After every Pause click the selector
returns to `safe wait`, so `force` cannot stay armed for an accidental next
pause.

### Pause modes

| Mode | When it pauses | What happens |
|---|---|---|
| `safe wait` | Default | The current step, including its reasoning and tools, finishes naturally. The next model step waits until Resume. |
| `safe stop` | Only while a model stream is active | Interrupts the current reasoning stream and keeps queued input. If no reasoning stream is active — for example, a tool is running — it behaves like `safe wait` and does not interrupt that tool. |
| `force` | Immediately | Interrupts current work, including running tools, and keeps queued input. |

`safe wait` is the safest choice for work with side effects. `safe stop` will
never interrupt a running tool just because a button was clicked. Use `force`
when you accept that risk.

### Commands

```text
/pause                  # safe wait
/pause safe-wait        # same as above
/pause safe-stop        # may interrupt reasoning
/pause force            # immediate interruption
/resume                 # continue from the pause boundary
/cancel                 # abort task, pause, and queued input
/p2coder                # show the current task-control state
```

The buttons use the same Host commands as typed slash commands, so both paths
have identical state transitions and return the same success or error text.

## How resume works

`safe wait` holds an already-proposed next step before it is committed. The
model is not called again for that step while paused. Resume releases the same
gate, so completed history is not replayed.

`force` and an interrupting `safe stop` call DSH’s public
`agent.cancel({ kind: 'user' }, { keepInbox: true })`. Steps already in the
Session log remain there. To wake an aborted turn, Resume records a short
`[p2coder]` user message that asks the model to continue from the last
completed step and verify an interrupted step’s actual result.

An interrupted tool may have performed part of an external side effect. DSH
does not automatically retry that tool call; a model can still decide to issue
a new call for work that was not completed. Treat forced interruption of a
write, command, or other mutating tool as potentially destructive and inspect
the result before continuing.

If the task finishes naturally before `safe wait` reaches the next boundary,
the pending pause request is removed because there is nothing left to pause.

The built-in DSH Stop button aborts the current turn without clearing the
explicit pause. This is intentional so that shutting down the DSH process does
not lose a saved pause. Use **Resume** or **Cancel** to leave that state.

## State and persistence

Pause requests and paused states are stored as one JSON file per session:

```text
~/.dsh/task-control/<sessionId>.json
```

Writes are atomic (a temporary file followed by rename). The file contains the
session id, pause status and mode, timestamps, and optional turn/step
coordinates. It does not contain prompts, model output, or tool arguments.

After DSH restarts, a saved pause is still applied when the session reopens:
the `agent/pre-step` gate holds the next model step. Resume after a restart
wakes the session through DSH’s normal message path.

Resume and Cancel delete the pause file. State files survive disabling the
plugin and are honored again after re-enabling. State is local to one DSH
process and machine; it is not synchronized between instances.

The browser polls a small read-only endpoint, `GET /p2coder/state?sessionId=…`.
It uses the WebServer’s normal authenticated access policy and accepts only a
conservative session-id allowlist. No session content is returned.

## Limitations and safety

- `safe stop` never interrupts a running tool; use `force` for that.
- A pause applies to one session. Child agents (subagents) have their own
  sessions and are not paused individually. A parent tool call waiting for a
  child finishes naturally in `safe wait` and is interrupted by `force`.
- `force` and an interrupting `safe stop` can interrupt tools with external
  side effects. Completed steps remain, but an interrupted call can still
  happen again as a new model action.
- Disabling the plugin releases waiting steps so they do not hang, unregisters
  its commands and listeners, and leaves existing state files on disk. Prefer
  Cancel before disabling while a task is active.
- The UI has been visually verified in dark theme and Russian locale on DSH
  0.3.0-rc.3. Light theme, narrow composer widths, and English/Chinese UI have
  not been visually verified by the maintainers.

## Development

No dependencies are required. With Node.js 20 or newer:

```sh
npm test
```

The tests can also be run individually:

```sh
node test/p2coder.test.mjs
node test/package.test.mjs
```

`test/p2coder.test.mjs` drives the Host controller with a small fake Agent and
Cordis context: it covers Pause/Resume/Cancel, all three modes, the
`agent/pre-step` gate, stopping an active stream, persistence across a new
plugin instance, and validation errors. `test/package.test.mjs` checks the
manifest, locale files, icon basics, and browser-module syntax.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the change checklist. For release
steps after creating the GitHub repository, see [RELEASING.md](RELEASING.md).

## Removal

Disable or remove the plugin on the **Plugins** page. Its buttons, commands,
and pause gate disappear. Existing files under `~/.dsh/task-control/` are not
deleted; remove them manually if they are no longer needed. Cancel an active
task before removing the plugin.

## Contributing, security, and license

- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Changelog](CHANGELOG.md)
- [MIT License](LICENSE)
