// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DirectiveBinding } from 'vue'

import { longpress } from '../longpress'

function touch(type: string, x = 10, y = 20, count = 1) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const touches = type === 'touchend' || type === 'touchcancel' ? [] : Array(count).fill({ clientX: x, clientY: y })
  Object.defineProperty(event, 'touches', { value: touches })
  return event
}

function mount(handler: (e: MouseEvent) => void) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  longpress.mounted!(el, { value: handler } as DirectiveBinding, null as any, null as any)
  return el
}

describe('v-longpress', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('calls the handler with a contextmenu event at the touch point after holding', () => {
    const handler = vi.fn()
    const el = mount(handler)

    el.dispatchEvent(touch('touchstart', 42, 84))
    vi.advanceTimersByTime(499)
    expect(handler).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(handler).toHaveBeenCalledTimes(1)
    const event = handler.mock.calls[0][0] as MouseEvent
    expect(event.type).toBe('contextmenu')
    expect(event.clientX).toBe(42)
    expect(event.clientY).toBe(84)
  })

  it('does not fire for a short tap', () => {
    const handler = vi.fn()
    const el = mount(handler)

    el.dispatchEvent(touch('touchstart'))
    vi.advanceTimersByTime(200)
    el.dispatchEvent(touch('touchend'))
    vi.advanceTimersByTime(1000)
    expect(handler).not.toHaveBeenCalled()
  })

  it('cancels when the finger moves (scrolling)', () => {
    const handler = vi.fn()
    const el = mount(handler)

    el.dispatchEvent(touch('touchstart', 10, 10))
    el.dispatchEvent(touch('touchmove', 10, 40))
    vi.advanceTimersByTime(1000)
    expect(handler).not.toHaveBeenCalled()
  })

  it('cancels when the browser opens its own context menu (Android)', () => {
    const handler = vi.fn()
    const el = mount(handler)

    el.dispatchEvent(touch('touchstart'))
    el.dispatchEvent(new Event('contextmenu'))
    vi.advanceTimersByTime(1000)
    expect(handler).not.toHaveBeenCalled()
  })

  it('swallows the click that follows a long-press, but not later taps', () => {
    const el = mount(vi.fn())
    const onClick = vi.fn()
    document.body.addEventListener('click', onClick)

    el.dispatchEvent(touch('touchstart'))
    vi.advanceTimersByTime(500)
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).not.toHaveBeenCalled()

    el.dispatchEvent(touch('touchstart'))
    el.dispatchEvent(touch('touchend'))
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
