import type { Directive } from 'vue'

// Long-press (touch hold) as a stand-in for right click.
//
// iOS Safari never fires `contextmenu` for a touch hold, so context menus bound
// with @contextmenu are unreachable there. This directive calls its handler with
// a synthetic `contextmenu` MouseEvent at the touch position after a hold.
//
//   <div @contextmenu.prevent="open" v-longpress="open" />

const HOLD_MS = 500
const MOVE_TOLERANCE = 10 // px a finger may drift before the hold is cancelled

type Handler = (event: MouseEvent) => void

interface State {
  handler?: Handler
  timer?: number
  x: number
  y: number
  fired: boolean
  listeners: Array<[string, EventListener, AddEventListenerOptions | boolean]>
}

const states = new WeakMap<HTMLElement, State>()

export const longpress: Directive<HTMLElement, Handler> = {
  mounted(el, binding) {
    const state: State = { handler: binding.value, x: 0, y: 0, fired: false, listeners: [] }

    const cancel = () => {
      if (state.timer) {
        clearTimeout(state.timer)
        state.timer = undefined
      }
    }

    const onStart = (e: Event) => {
      const touch = (e as TouchEvent).touches[0]
      if (!touch || (e as TouchEvent).touches.length > 1) return cancel()

      state.x = touch.clientX
      state.y = touch.clientY
      state.fired = false
      cancel()
      state.timer = window.setTimeout(() => {
        state.timer = undefined
        state.fired = true
        state.handler?.(
          new MouseEvent('contextmenu', { clientX: state.x, clientY: state.y, bubbles: true, cancelable: true }),
        )
      }, HOLD_MS)
    }

    const onMove = (e: Event) => {
      const touch = (e as TouchEvent).touches[0]
      if (!touch) return
      if (Math.abs(touch.clientX - state.x) > MOVE_TOLERANCE || Math.abs(touch.clientY - state.y) > MOVE_TOLERANCE) {
        cancel()
      }
    }

    // the browser's own long-press menu (Android) already opened ours via @contextmenu
    const onNativeContext = () => cancel()

    // swallow the click that follows a fired long-press
    const onClick = (e: Event) => {
      if (state.fired) {
        state.fired = false
        e.preventDefault()
        e.stopPropagation()
      }
    }

    state.listeners = [
      ['touchstart', onStart, { passive: true }],
      ['touchmove', onMove, { passive: true }],
      ['touchend', cancel, { passive: true }],
      ['touchcancel', cancel, { passive: true }],
      ['contextmenu', onNativeContext, false],
      ['click', onClick, true],
    ]
    for (const [type, fn, opts] of state.listeners) el.addEventListener(type, fn, opts)

    states.set(el, state)
  },

  updated(el, binding) {
    const state = states.get(el)
    if (state) state.handler = binding.value
  },

  unmounted(el) {
    const state = states.get(el)
    if (!state) return
    if (state.timer) clearTimeout(state.timer)
    for (const [type, fn, opts] of state.listeners) el.removeEventListener(type, fn, opts)
    states.delete(el)
  },
}
