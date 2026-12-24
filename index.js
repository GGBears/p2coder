/**
 * p2coder: pause, resume, and cancel for tasks running in DSH Web.
 *
 * The agent loop is owned by DSH. This plugin adds a durable pause gate at the
 * next-step boundary and uses the public Agent cancellation API for the two
 * interrupting modes. No fake session events are written; the model continues
 * from the committed Session log.
 */

import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const STATE_VERSION = 1
const SESSION_ID = /^[A-Za-z0-9._-]{1,200}$/
const MODES = new Set(['safe-wait', 'safe-stop', 'force'])
const RESUME_TEXT = [
  '[p2coder] Возобновление после паузы.',
  'Продолжай с последнего завершённого шага и не повторяй уже выполненную работу.',
  'Если предыдущий шаг был прерван, сначала проверь его фактический результат.',
].join(' ')

export const inject = ['commands', 'agents', 'webServer']

function now() {
  return new Date().toISOString()
}

function resolveStateDir(value) {
  if (typeof value === 'string' && value.trim() !== '') {
    return path.resolve(value.trim().replace(/^~(?=$|[\\/])/, os.homedir()))
  }
  return path.join(os.homedir(), '.dsh', 'task-control')
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error)
}

function parseMode(raw) {
  const value = String(raw ?? '').trim().toLowerCase()
  if (value === '' || value === 'safe-wait' || value === 'safe_wait' || value === 'wait' || value === 'safe') {
    return 'safe-wait'
  }
  if (value === 'safe-stop' || value === 'safe_stop' || value === 'stop') return 'safe-stop'
  if (value === 'force' || value === 'now' || value === 'immediate') return 'force'
  return undefined
}

function modeLabel(mode) {
  if (mode === 'safe-wait') return 'safe wait'
  if (mode === 'safe-stop') return 'safe stop'
  return 'force'
}

function isValidState(value, sessionId) {
  if (!value || typeof value !== 'object') return false
  if (value.version !== STATE_VERSION || value.sessionId !== sessionId) return false
  if (value.status !== 'pause_requested' && value.status !== 'paused') return false
  if (!MODES.has(value.mode)) return false
  if (typeof value.requestedAt !== 'string' || typeof value.updatedAt !== 'string') return false
  if (value.abortedTurn !== undefined && typeof value.abortedTurn !== 'boolean') return false
  return true
}

function createWaiter() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

export function apply(ctx, config = {}) {
  const stateDir = resolveStateDir(config?.stateDir)
  const states = new Map()
  const loaded = new Set()
  /** @type {Map<string, Set<() => void>>} */
  const waiters = new Map()
  const streaming = new Set()
  const disposing = new Set()
  const disposers = []
  let disposed = false

  function stateFile(sessionId) {
    if (!SESSION_ID.test(sessionId)) throw new Error('Invalid session id')
    return path.join(stateDir, `${sessionId}.json`)
  }

  function warn(scope, error) {
    try {
      ctx.logger?.warn?.(`p2coder: ${scope}: ${errorText(error)}`)
    } catch {
      // Logging must never break task control.
    }
  }

  /** Read a state file once per plugin lifetime. Process memory is the live copy. */
  function loadState(sessionId) {
    if (loaded.has(sessionId)) return states.get(sessionId) ?? null
    loaded.add(sessionId)
    let value = null
    try {
      const parsed = JSON.parse(fs.readFileSync(stateFile(sessionId), 'utf8'))
      if (isValidState(parsed, sessionId)) value = parsed
      else warn(`ignoring malformed state for ${sessionId}`, 'validation failed')
    } catch (error) {
      if (error?.code !== 'ENOENT') warn(`could not read state for ${sessionId}`, error)
    }
    states.set(sessionId, value)
    return value
  }

  /** Commit a state change in memory and atomically on disk. */
  function commit(sessionId, value) {
    states.set(sessionId, value)
    loaded.add(sessionId)
    let failure = null
    try {
      if (value === null) {
        fs.unlinkSync(stateFile(sessionId))
      } else {
        value.updatedAt = now()
        fs.mkdirSync(stateDir, { recursive: true })
        const target = stateFile(sessionId)
        const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`
        try {
          fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
          fs.renameSync(temporary, target)
        } finally {
          try { fs.unlinkSync(temporary) } catch (error) { if (error?.code !== 'ENOENT') warn('temporary state cleanup failed', error) }
        }
      }
    } catch (error) {
      if (!(value === null && error?.code === 'ENOENT')) {
        failure = error
        warn(`could not persist state for ${sessionId}`, error)
      }
    }
    return failure
  }

  function persistNote(failure) {
    return failure === null ? '' : ' Внимание: состояние не удалось сохранить на диск; после перезапуска оно может потеряться.'
  }

  function addWaiter(sessionId, release) {
    let set = waiters.get(sessionId)
    if (set === undefined) {
      set = new Set()
      waiters.set(sessionId, set)
    }
    set.add(release)
    return () => {
      set.delete(release)
      if (set.size === 0) waiters.delete(sessionId)
    }
  }

  function releaseWaiters(sessionId, proceed) {
    const set = waiters.get(sessionId)
    if (set === undefined) return false
    waiters.delete(sessionId)
    for (const release of [...set]) release(proceed)
    return true
  }

  function response(body, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    })
  }

  function statusLine(sessionId) {
    const state = loadState(sessionId)
    if (state === null) return 'p2coder: активной паузы нет.'
    if (state.status === 'pause_requested') {
      return `p2coder: пауза запрошена (${modeLabel(state.mode)}); она сработает перед следующим шагом.`
    }
    const at = state.abortedTurn ? 'текущая работа была прервана' : 'выполнение удерживается перед следующим шагом'
    return `p2coder: пауза (${modeLabel(state.mode)}), ${at}.`
  }

  function pause(agent, rawMode) {
    const sessionId = agent.session.id
    const mode = parseMode(rawMode)
    if (mode === undefined) {
      return { kind: 'error', text: 'Неизвестный режим. Используйте: /pause [safe-wait|safe-stop|force].' }
    }
    let state = loadState(sessionId)
    if (state?.status === 'paused') {
      return { kind: 'error', text: 'Задача уже на паузе. Используйте /resume чтобы продолжить, или /cancel чтобы отменить её.' }
    }

    // A second /pause while a request is pending can upgrade it, which makes
    // safe wait -> force possible even while a long tool call is still running.
    if (state?.status === 'pause_requested') {
      if (mode === 'force' || (mode === 'safe-stop' && streaming.has(sessionId))) {
        const next = {
          ...state,
          mode,
          status: 'paused',
          abortedTurn: true,
          abortedAt: now(),
        }
        const failure = commit(sessionId, next)
        agent.cancel({ kind: 'user' }, { keepInbox: true })
        return {
          kind: 'success',
          text: `Пауза усилена до ${modeLabel(mode)}: текущая работа прервана, очередь сохранена.${persistNote(failure)}`,
        }
      }
      const next = { ...state, mode }
      const failure = commit(sessionId, next)
      return {
        kind: 'success',
        text: `Пауза уже запрошена; режим изменён на ${modeLabel(mode)}. Она сработает перед следующим шагом.${persistNote(failure)}`,
      }
    }

    if (agent.status !== 'running') {
      return { kind: 'error', text: 'Сейчас задача не выполняется — ставить на паузу нечего.' }
    }

    state = {
      version: STATE_VERSION,
      sessionId,
      status: 'pause_requested',
      mode,
      requestedAt: now(),
      updatedAt: now(),
      abortedTurn: false,
    }
    let failure = commit(sessionId, state)

    // safe-stop may interrupt a live model stream, but never a running tool:
    // with no live stream it behaves like safe wait until the next boundary.
    if (mode === 'force' || (mode === 'safe-stop' && streaming.has(sessionId))) {
      state = {
        ...state,
        status: 'paused',
        abortedTurn: true,
        abortedAt: now(),
      }
      failure = commit(sessionId, state) ?? failure
      agent.cancel({ kind: 'user' }, { keepInbox: true })
      return {
        kind: 'success',
        text: mode === 'force'
          ? `Принудительная пауза: текущая работа прервана, очередь сохранена.${persistNote(failure)}`
          : `Safe stop: текущее рассуждение прервано, очередь сохранена.${persistNote(failure)}`,
      }
    }

    const detail = mode === 'safe-stop'
      ? 'Инструменты не выполняются, поэтому пауза сработает перед следующим шагом.'
      : 'Текущий шаг завершится естественно; следующий шаг не начнётся до возобновления.'
    return { kind: 'success', text: `Пауза запрошена (${modeLabel(mode)}). ${detail}${persistNote(failure)}` }
  }

  function resume(agent) {
    const sessionId = agent.session.id
    const state = loadState(sessionId)
    if (state === null) return { kind: 'error', text: 'Активной паузы нет — возобновлять нечего.' }

    const hadWaiter = releaseWaiters(sessionId, true)
    const failure = commit(sessionId, null)
    let sentWake = false

    // A live pre-step waiter resumes directly. After an aborted turn, or after
    // a Host restart dropped the waiter, a new waking input is required. That
    // input lives in the normal log; completed steps are not replayed.
    if (!hadWaiter && state.status === 'paused') {
      agent.followup({
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: RESUME_TEXT }],
        source: { kind: 'p2coder' },
      })
      sentWake = true
    }

    const text = hadWaiter
      ? 'Пауза снята; выполнение продолжается с места остановки.'
      : sentWake
        ? 'Выполнение возобновлено с последнего завершённого шага.'
        : 'Запрос паузы снят; активной работы для возобновления нет.'
    return { kind: 'success', text: `${text}${persistNote(failure)}` }
  }

  function cancel(agent) {
    const sessionId = agent.session.id
    const state = loadState(sessionId)
    if (state === null && agent.status !== 'running') {
      return { kind: 'error', text: 'Нечего отменять: задача не выполняется и активной паузы нет.' }
    }
    // Clear the gate first: the abort below then cannot be mistaken for an
    // external Stop and leave a stale paused state behind.
    const failure = commit(sessionId, null)
    agent.cancel({ kind: 'user' }, { keepInbox: false })
    return {
      kind: 'success',
      text: `Задача отменена; очередь входящих сообщений очищена.${persistNote(failure)}`,
    }
  }

  async function gate(payload, next) {
    if (disposed) return next()
    const { agent, turn, step, signal } = payload
    const sessionId = agent.session.id
    let state = loadState(sessionId)
    if (state === null) return next()

    // Reaching this boundary is the pause point. If an aborted turn was resumed
    // by a fresh message while still paused, this is a new boundary too.
    if (state.status === 'pause_requested' || state.abortedTurn === true) {
      state = {
        ...state,
        status: 'paused',
        abortedTurn: false,
        boundaryReachedAt: now(),
        turn,
        step,
      }
      commit(sessionId, state)
    }

    const waiter = createWaiter()
    let released = false
    let removeWaiter
    const releaseThis = proceed => {
      if (released) return
      released = true
      removeWaiter?.()
      waiter.resolve(proceed)
    }
    removeWaiter = addWaiter(sessionId, releaseThis)
    const onAbort = () => releaseThis(false)
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })

    const proceed = await waiter.promise
    signal.removeEventListener('abort', onAbort)
    removeWaiter()
    if (!proceed || signal.aborted) {
      // Only explicit /resume, /cancel, force/safe-stop pause, or a natural
      // finish may change the pause state. In particular, a Host shutdown or
      // the native Stop button must not silently erase a persisted pause.
      signal.throwIfAborted()
      throw new Error('p2coder: pause gate was released without a resume')
    }
    return next()
  }

  // The web page reads this small authenticated, read-only endpoint to paint
  // button state. It is protected by the WebServer's default `required` auth.
  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: '/p2coder/state',
    resource: async (request) => {
      const sessionId = new URL(request.url).searchParams.get('sessionId') ?? ''
      if (!SESSION_ID.test(sessionId)) return response({ error: 'invalid-session-id' }, 400)
      const state = loadState(sessionId)
      return response({
        version: STATE_VERSION,
        sessionId,
        state: state === null ? null : { ...state },
      })
    },
  }))

  disposers.push(ctx.commands.register({
    name: 'pause',
    description: 'Поставить задачу на паузу: /pause [safe-wait|safe-stop|force]',
    input: { hint: '[safe-wait|safe-stop|force]' },
    handler: ({ agent, rawInput }) => pause(agent, rawInput),
  }))
  disposers.push(ctx.commands.register({
    name: 'resume',
    description: 'Возобновить задачу с места паузы без повтора выполненного',
    handler: ({ agent }) => resume(agent),
  }))
  disposers.push(ctx.commands.register({
    name: 'cancel',
    description: 'Отменить текущую задачу, ее паузу и очередь входящих',
    handler: ({ agent }) => cancel(agent),
  }))
  disposers.push(ctx.commands.register({
    name: 'p2coder',
    description: 'Показать состояние управления задачей p2coder',
    handler: ({ agent }) => ({ kind: 'success', text: statusLine(agent.session.id) }),
  }))

  disposers.push(ctx.on('agent/pre-step', gate))
  disposers.push(ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    if (frame.type === 'start') streaming.add(agent.session.id)
    else if (frame.type === 'end') streaming.delete(agent.session.id)
  }))
  disposers.push(ctx.on('agent/status', ({ agent, status }) => {
    const sessionId = agent.session.id
    if (status !== 'idle') return
    streaming.delete(sessionId)
    if (disposed || disposing.has(sessionId)) return
    const state = loadState(sessionId)
    // safe wait waited for a natural finish and the whole task finished before
    // another step: there is nothing left to pause. Do not create a zombie pause.
    if (state?.status === 'pause_requested' && (waiters.get(sessionId)?.size ?? 0) === 0) {
      commit(sessionId, null)
    }
  }))
  disposers.push(ctx.on('agent/disposed', ({ agent }) => {
    const sessionId = agent.session.id
    disposing.add(sessionId)
    streaming.delete(sessionId)
    releaseWaiters(sessionId, false)
  }))
  disposers.push(ctx.on('agent/created', ({ agent }) => {
    disposing.delete(agent.session.id)
  }))

  ctx.effect(() => () => {
    disposed = true
    for (const sessionId of [...waiters.keys()]) releaseWaiters(sessionId, true)
    for (const dispose of disposers.reverse()) {
      try { dispose() } catch (error) { warn('cleanup failed', error) }
    }
  }, 'p2coder: task-control resources')
}
