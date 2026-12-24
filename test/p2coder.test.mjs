import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const { apply } = await import(pathToFileURL(path.join(root, 'index.js')).href)
const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p2coder-test-'))

function createHost() {
  const commands = new Map()
  const listeners = new Map()
  const routes = new Map()
  const effects = []
  const warnings = []
  const ctx = {
    logger: { warn: (...args) => warnings.push(args.join(' ')) },
    commands: {
      register(definition) {
        assert.equal(commands.has(definition.name), false, `duplicate command ${definition.name}`)
        commands.set(definition.name, definition)
        return () => commands.delete(definition.name)
      },
    },
    webServer: {
      register(route) {
        assert.equal(routes.has(route.path), false)
        routes.set(route.path, route)
        return () => routes.delete(route.path)
      },
    },
    on(name, listener) {
      const list = listeners.get(name) ?? []
      list.push(listener)
      listeners.set(name, list)
      return () => {
        const current = listeners.get(name) ?? []
        listeners.set(name, current.filter(item => item !== listener))
      }
    },
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') effects.push(cleanup)
    },
  }
  apply(ctx, { stateDir })
  const host = {
    ctx,
    commands,
    listeners,
    routes,
    warnings,
    emit(name, payload) {
      for (const listener of [...(listeners.get(name) ?? [])]) listener(payload)
    },
    async command(name, agent, rawInput = '') {
      const definition = commands.get(name)
      assert.ok(definition, `missing command ${name}`)
      return await definition.handler({ agent, rawInput, attachments: [], signal: new AbortController().signal })
    },
    async state(sessionId) {
      const route = routes.get('/p2coder/state')
      const response = await route.resource(new Request(`http://localhost/p2coder/state?sessionId=${sessionId}`))
      assert.equal(response.status, 200)
      return (await response.json()).state
    },
    dispose() {
      for (const cleanup of effects.splice(0)) cleanup()
    },
  }
  return host
}

function createAgent(sessionId, status = 'running') {
  const controller = new AbortController()
  return {
    status,
    session: { id: sessionId },
    controller,
    cancelCalls: [],
    followups: [],
    inboxCleared: false,
    cancel(cause, options = {}) {
      this.cancelCalls.push({ cause, options })
      if (!options.keepInbox) this.inboxCleared = true
      if (this.status === 'running' && !controller.signal.aborted) controller.abort(cause)
    },
    followup(message) {
      this.followups.push(message)
      this.status = 'running'
    },
  }
}

function gateFor(host, agent, controller = new AbortController()) {
  let entered = 0
  const payload = {
    agent,
    messages: [],
    turn: 1,
    step: 1,
    signal: controller.signal,
    modelSelection: { provider: 'test', model: 'test' },
  }
  const next = async () => {
    entered++
    return { kind: 'enter', messages: [] }
  }
  const promise = host.listeners.get('agent/pre-step')[0](payload, next)
  return { promise, next, controller, get entered() { return entered } }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))
const fileFor = sessionId => path.join(stateDir, `${sessionId}.json`)
const readFile = sessionId => JSON.parse(fs.readFileSync(fileFor(sessionId), 'utf8'))
const exists = sessionId => fs.existsSync(fileFor(sessionId))

// 1. Default pause, upgrade to force, then resume sends a waking message.
{
  const host = createHost()
  const agent = createAgent('session-basic')
  assert.equal((await host.command('pause', agent)).kind, 'success')
  assert.equal((await host.state('session-basic')).status, 'pause_requested')
  assert.equal(readFile('session-basic').mode, 'safe-wait')
  assert.equal((await host.command('pause', agent, ' force')).kind, 'success')
  assert.equal((await host.state('session-basic')).status, 'paused')
  assert.equal((await host.state('session-basic')).abortedTurn, true)
  assert.equal(agent.cancelCalls.length, 1)
  assert.deepEqual(agent.cancelCalls[0].options, { keepInbox: true })
  assert.equal((await host.command('pause', agent, '')).kind, 'error')
  assert.equal((await host.command('resume', agent)).kind, 'success')
  assert.equal(await host.state('session-basic'), null)
  assert.equal(exists('session-basic'), false)
  assert.equal(agent.followups.length, 1)
  assert.equal(agent.followups[0].role, 'user')
  assert.equal(agent.followups[0].source.kind, 'p2coder')
  assert.match(agent.followups[0].content[0].text, /не повторяй/)
  assert.equal((await host.command('resume', agent)).kind, 'error')
  host.dispose()
}

// 2. safe wait blocks the proposed next step exactly once and resumes without
// adding a new user message or clearing the queue.
{
  const host = createHost()
  const agent = createAgent('session-gate')
  assert.equal((await host.command('pause', agent)).kind, 'success')
  const gate = gateFor(host, agent, agent.controller)
  await settle()
  assert.equal(gate.entered, 0)
  assert.equal((await host.state('session-gate')).status, 'paused')
  assert.equal((await host.state('session-gate')).abortedTurn, false)
  assert.equal((await host.state('session-gate')).turn, 1)
  assert.equal((await host.state('session-gate')).step, 1)
  const resumed = await host.command('resume', agent)
  assert.equal(resumed.kind, 'success')
  assert.equal((await gate.promise).kind, 'enter')
  assert.equal(gate.entered, 1)
  assert.equal(agent.followups.length, 0)
  assert.equal(agent.cancelCalls.length, 0)
  assert.equal(await host.state('session-gate'), null)
  host.dispose()
}

// 3. safe stop interrupts only a live model stream. With a tool-like gap it
// falls back to safe wait instead of cancelling.
{
  const host = createHost()
  const streaming = createAgent('session-stream')
  host.emit('agent/assistant-stream', { agent: streaming, frame: { type: 'start', attemptId: 'a', revision: 1, turn: 1, step: 1 } })
  assert.equal((await host.command('pause', streaming, 'safe-stop')).kind, 'success')
  assert.equal((await host.state('session-stream')).status, 'paused')
  assert.equal((await host.state('session-stream')).abortedTurn, true)
  assert.equal(streaming.cancelCalls.length, 1)

  const waiting = createAgent('session-not-streaming')
  assert.equal((await host.command('pause', waiting, 'safe-stop')).kind, 'success')
  assert.equal((await host.state('session-not-streaming')).status, 'pause_requested')
  assert.equal(waiting.cancelCalls.length, 0)
  const gate = gateFor(host, waiting)
  await settle()
  assert.equal((await host.state('session-not-streaming')).status, 'paused')
  await host.command('resume', waiting)
  await gate.promise
  assert.equal(gate.entered, 1)
  host.dispose()
}

// 4. cancel clears a boundary pause, aborts its gate, and clears the inbox.
{
  const host = createHost()
  const agent = createAgent('session-cancel')
  await host.command('pause', agent)
  const gate = gateFor(host, agent, agent.controller)
  await settle()
  assert.equal((await host.state('session-cancel')).status, 'paused')
  const result = await host.command('cancel', agent)
  assert.equal(result.kind, 'success')
  await assert.rejects(gate.promise)
  assert.equal(gate.entered, 0)
  assert.equal(await host.state('session-cancel'), null)
  assert.equal(agent.cancelCalls.length, 1)
  assert.deepEqual(agent.cancelCalls[0].options, { keepInbox: false })
  assert.equal(agent.inboxCleared, true)
  agent.status = 'idle'
  assert.equal((await host.command('cancel', agent)).kind, 'error')
  host.dispose()
}

// 5. A native Stop (bare abort signal) does not erase the explicit pause.
{
  const host = createHost()
  const agent = createAgent('session-native-stop')
  await host.command('pause', agent)
  const gate = gateFor(host, agent)
  await settle()
  gate.controller.abort({ kind: 'user' })
  await assert.rejects(gate.promise)
  assert.equal((await host.state('session-native-stop')).status, 'paused')
  assert.equal((await host.command('resume', agent)).kind, 'success')
  assert.equal(agent.followups.length, 1)
  host.dispose()
}

// 6. Natural completion before the next boundary removes a useless pending request.
{
  const host = createHost()
  const agent = createAgent('session-finished')
  await host.command('pause', agent)
  host.emit('agent/status', { agent, status: 'idle' })
  assert.equal(await host.state('session-finished'), null)
  assert.equal(exists('session-finished'), false)
  host.dispose()
}

// 7. A persisted boundary pause survives a Host restart and resumes via a
// waking message when the old in-memory waiter no longer exists.
{
  const first = createHost()
  const oldAgent = createAgent('session-restart')
  await first.command('pause', oldAgent)
  const oldGate = gateFor(first, oldAgent)
  await settle()
  assert.equal((await first.state('session-restart')).status, 'paused')
  first.dispose()
  await oldGate.promise

  const second = createHost()
  const newAgent = createAgent('session-restart', 'idle')
  const persisted = await second.state('session-restart')
  assert.equal(persisted.status, 'paused')
  assert.equal(persisted.boundaryReachedAt !== undefined, true)
  assert.equal((await second.command('resume', newAgent)).kind, 'success')
  assert.equal(await second.state('session-restart'), null)
  assert.equal(newAgent.followups.length, 1)
  assert.equal(newAgent.cancelCalls.length, 0)
  second.dispose()
}

// 8. State validation and API errors.
{
  const host = createHost()
  const route = host.routes.get('/p2coder/state')
  const bad = await route.resource(new Request('http://localhost/p2coder/state?sessionId=..%2Fescape'))
  assert.equal(bad.status, 400)
  fs.writeFileSync(fileFor('session-corrupt'), '{not json')
  assert.equal(await host.state('session-corrupt'), null)
  assert.equal(host.warnings.length >= 1, true)
  const invalidMode = await host.command('pause', createAgent('session-invalid-mode'), 'turbo')
  assert.equal(invalidMode.kind, 'error')
  host.dispose()
}

fs.rmSync(stateDir, { recursive: true, force: true })
console.log('p2coder unit tests: PASS (8 groups)')
