window.__ModuleLoader__.load({
  id: 'p2coder',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useId, useMemo, useRef, useState } = React

    const NS = 'p2coder'
    const LOCALE = {
      en: {
        pause: 'Pause',
        resume: 'Resume',
        cancel: 'Cancel',
        controlsLabel: 'Task controls',
        mode: 'Pause mode',
        modeHelp: 'Safe wait lets the current step finish. Safe stop may interrupt reasoning but never a running tool. Force interrupts immediately.',
        modeSafeWait: 'Safe wait',
        modeSafeStop: 'Safe stop',
        modeForce: 'Force',
        statusQueued: 'Pause requested ({mode})…',
        statusPaused: 'Paused ({mode})',
        stateUnavailable: 'State unavailable',
        commandFailed: 'Could not run the task-control command.',
        pauseHint: 'Choose a mode above, then pause. Clicking Pause again while a request is pending changes the mode.',
      },
      ru: {
        pause: 'Пауза',
        resume: 'Возобновить',
        cancel: 'Отмена',
        controlsLabel: 'Управление задачей',
        mode: 'Режим паузы',
        modeHelp: 'Safe wait: текущий шаг завершается сам. Safe stop: можно прервать рассуждение, но не работающий инструмент. Force: немедленное прерывание.',
        modeSafeWait: 'Safe wait',
        modeSafeStop: 'Safe stop',
        modeForce: 'Force',
        statusQueued: 'Пауза запрошена ({mode})…',
        statusPaused: 'На паузе ({mode})',
        stateUnavailable: 'Состояние недоступно',
        commandFailed: 'Не удалось выполнить команду управления задачей.',
        pauseHint: 'Выберите режим рядом и нажмите «Пауза». Повторное нажатие, пока запрос ожидает шага, меняет режим.',
      },
      zh: {
        pause: '暂停',
        resume: '继续',
        cancel: '取消',
        controlsLabel: '任务控制',
        mode: '暂停模式',
        modeHelp: 'Safe wait 等待当前步骤自然完成。Safe stop 可中断推理，但不会中断运行中的工具。Force 立即中断。',
        modeSafeWait: 'Safe wait',
        modeSafeStop: 'Safe stop',
        modeForce: 'Force',
        statusQueued: '已请求暂停（{mode}）…',
        statusPaused: '已暂停（{mode}）',
        stateUnavailable: '状态不可用',
        commandFailed: '无法执行任务控制命令。',
        pauseHint: '先选择模式，再点击“暂停”。请求尚未生效时再次点击“暂停”可以切换模式。',
      },
    }

    const CSS = `
.p2c-root {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 3px;
  min-width: 0;
  font-family: var(--dsw-font-family);
}
.p2c-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
.p2c-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.p2c-btn:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid); }
.p2c-btn:focus-visible, .p2c-select:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 1px;
}
.p2c-btn:disabled { opacity: 0.4; cursor: default; }
.p2c-glyph { font-size: 13px; line-height: 1; }
.p2c-select {
  height: 28px;
  max-width: 92px;
  padding: 0 3px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.p2c-select:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.p2c-select:disabled { opacity: 0.4; cursor: default; }
.p2c-status {
  padding: 0 2px;
  color: var(--dsw-alias-label-caption);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}
.p2c-error {
  flex-basis: 100%;
  max-width: 360px;
  padding: 1px 6px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
  font-size: 11px;
  line-height: 18px;
}
.p2c-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
`

    function sameState(a, b) {
      if (a === b) return true
      if (a === null || b === null || a === undefined || b === undefined) return false
      return a.version === b.version
        && a.sessionId === b.sessionId
        && a.status === b.status
        && a.mode === b.mode
        && a.abortedTurn === b.abortedTurn
        && a.updatedAt === b.updatedAt
    }

    function TaskControls(props) {
      const { ctx, sessionId, useSession } = props
      const running = useSession ? useSession(snapshot => snapshot.running) === true : false
      const [, setLocaleRevision] = useState(0)
      const [mode, setMode] = useState('safe-wait')
      const [state, setState] = useState(null)
      const [available, setAvailable] = useState(true)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [refreshKey, setRefreshKey] = useState(0)
      const busyRef = useRef(false)
      const lastSession = useRef(sessionId)
      const helpId = useId()
      const t = useMemo(() => ctx.locale.bind(NS), [ctx])

      useEffect(() => ctx.locale.subscribe(() => setLocaleRevision(value => value + 1)), [ctx])

      useEffect(() => {
        if (lastSession.current === sessionId) return
        lastSession.current = sessionId
        setMode('safe-wait')
        setError(null)
        setState(null)
      }, [sessionId])

      useEffect(() => {
        if (!sessionId) return undefined
        let stopped = false
        let timer
        let controller
        const tick = async () => {
          controller = new AbortController()
          try {
            const query = new URLSearchParams({ sessionId })
            const response = await fetch(`/p2coder/state?${query.toString()}`, {
              method: 'GET',
              credentials: 'same-origin',
              headers: { accept: 'application/json' },
              cache: 'no-store',
              signal: controller.signal,
            })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const payload = await response.json()
            if (stopped) return
            setAvailable(true)
            const next = payload && payload.state ? payload.state : null
            setState(previous => sameState(previous, next) ? previous : next)
          } catch (cause) {
            if (!stopped && cause && cause.name !== 'AbortError') setAvailable(false)
          } finally {
            if (!stopped) timer = setTimeout(tick, 800)
          }
        }
        void tick()
        return () => {
          stopped = true
          clearTimeout(timer)
          controller?.abort()
        }
      }, [sessionId, refreshKey])

      const run = useCallback(async (line) => {
        if (busyRef.current) return
        busyRef.current = true
        setBusy(true)
        setError(null)
        try {
          const response = await ctx.remote.commands.execute(sessionId, line, [])
          if (!response || !response.ok) {
            const detail = response && response.error
              ? [response.error.code, response.error.message].filter(Boolean).join(': ')
              : ''
            setError(detail || t('commandFailed'))
          } else if (!response.value) {
            setError(t('commandFailed'))
          } else if (response.value.result.kind === 'error') {
            setError(response.value.result.text || t('commandFailed'))
          }
        } catch (cause) {
          setError(cause && cause.message ? cause.message : t('commandFailed'))
        } finally {
          busyRef.current = false
          setBusy(false)
          setRefreshKey(value => value + 1)
        }
      }, [ctx, sessionId, t])

      const modeText = value => value === 'safe-wait'
        ? t('modeSafeWait')
        : value === 'safe-stop' ? t('modeSafeStop') : t('modeForce')
      const statusText = state === null
        ? null
        : state.status === 'pause_requested'
          ? t('statusQueued', { mode: modeText(state.mode) })
          : t('statusPaused', { mode: modeText(state.mode) })

      const pauseDisabled = busy || !running || (state !== null && state.status === 'paused')
      const resumeDisabled = busy || state === null
      const cancelDisabled = busy || !(running || state !== null)
      // A destructive mode is a one-shot choice: never leave Force selected
      // for an unsuspecting next Pause click after a resume or cancel.
      const pauseFromButton = () => {
        const chosen = mode
        setMode('safe-wait')
        void run(`/pause ${chosen}`)
      }

      const button = (glyph, label, action, disabled, title) => h('button', {
        type: 'button',
        className: 'p2c-btn',
        disabled,
        title: title || label,
        onClick: action,
      }, h('span', { className: 'p2c-glyph', 'aria-hidden': true }, glyph), h('span', null, label))

      return h('div', {
        className: 'p2c-root',
        'data-p2coder': '',
        role: 'group',
        'aria-label': t('controlsLabel'),
        'aria-busy': busy ? 'true' : undefined,
      },
        h('style', null, CSS),
        h('span', { id: helpId, className: 'p2c-sr-only' }, t('modeHelp')),
        button('⏸', t('pause'), pauseFromButton, pauseDisabled, t('pauseHint')),
        button('▶', t('resume'), () => { void run('/resume') }, resumeDisabled),
        button('⏹', t('cancel'), () => { void run('/cancel') }, cancelDisabled),
        h('select', {
          className: 'p2c-select',
          value: mode,
          disabled: busy || (state !== null && state.status === 'paused'),
          title: t('modeHelp'),
          'aria-label': t('mode'),
          'aria-describedby': helpId,
          onChange: event => setMode(event.target.value),
        },
        h('option', { value: 'safe-wait' }, t('modeSafeWait')),
        h('option', { value: 'safe-stop' }, t('modeSafeStop')),
        h('option', { value: 'force' }, t('modeForce'))),
        statusText && h('span', { className: 'p2c-status', role: 'status', 'aria-live': 'polite', title: t('modeHelp') }, statusText),
        !available && h('span', { className: 'p2c-status', role: 'status' }, t('stateUnavailable')),
        error && h('span', { className: 'p2c-error', role: 'alert' }, error),
      )
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.commands'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, LOCALE), 'p2coder: locale')
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'p2coder',
          order: 40,
          label: 'p2coder',
        }, props => h(TaskControls, { ...props, ctx })))
      },
    }
  },
})
