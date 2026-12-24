# Contributing

Thanks for taking the time to improve p2coder.

## Before opening an issue

- Check that you are running **DSH 0.3.0-rc.3** or another version accepted by
  the `engines.dsh` range in `package.json`.
- Search existing issues and include the DSH version, operating system, the
  selected pause mode, and the last command result.
- For security reports, do **not** open a public issue. Follow
  [SECURITY.md](SECURITY.md).

## Development

p2coder has no npm dependencies and no build step. Source files are plain ESM.
For local tests use Node.js 20 or newer:

```sh
npm test
```

The two test commands can also be run separately:

```sh
node test/p2coder.test.mjs
node test/package.test.mjs
```

`test/p2coder.test.mjs` exercises the Host controller with a small fake
Agent/Cordis environment. `test/package.test.mjs` checks the manifest, locale
resources, icon basics, and that the browser client still parses.

### Manual smoke test

1. Install the local directory from **Plugins → Add plugin**.
2. Open a new session and ask for a tool that takes at least 30 seconds.
3. While it runs, click **Pause** with `safe wait` selected.
4. After the tool completes and the status says “Paused”, click **Resume** and
   confirm that the task completes.
5. Repeat with **Cancel**: the task and pause file must disappear.
6. Optionally test `/pause force` followed by **Resume**.

Keep test sessions separate from real work. Archive them afterwards; do not
commit `~/.dsh/task-control` or session logs.

## Making changes

- Keep the Host half free of third-party imports; Node built-ins are sufficient.
- Keep the browser module compatible with `window.__ModuleLoader__.load` and
  `require('react')`. Do not add a build step or duplicate React.
- Use existing `--dsw-*` theme tokens and keep controls accessible: text labels,
  disabled states, focus outlines, and live status/error roles.
- Do not append custom Session events. Completion semantics follow DSH’s public
  Agent API and normal Session log.
- A mode that interrupts tools must be treated as potentially destructive;
  never make `force` sticky across a completed Pause click.
- Add or update controller tests for state-machine changes. Update both
  `README.md` and `README.ru.md` for user-visible changes.
- Record user-visible changes in [CHANGELOG.md](CHANGELOG.md) under
  `[Unreleased]`.
- Compatibility belongs in `package.json` (`engines.dsh`) and in the README;
  do not widen the range without testing the new DSH version.

## Pull requests

Use a focused branch and describe the problem, the change, and the verification
you performed. Complete the pull-request checklist. By contributing, you agree
that your contributions are licensed under the MIT License.
