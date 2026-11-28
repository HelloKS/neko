// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useChatStore, NewMessage } from '../chat'

function text(seq: number | undefined, content = `m${seq}`): NewMessage {
  return { id: 'someone', content, type: 'text', created: new Date(), seq, displayname: 'someone' }
}

describe('chat store recovery', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('tracks the highest sequence number seen', () => {
    const chat = useChatStore()
    chat.addMessage(text(3))
    chat.addMessage(text(5))
    chat.addMessage({ id: 'x', content: 'joined', type: 'event', created: new Date() })
    expect(chat.lastSeq).toBe(5)
  })

  it('recovers only on the same server run', () => {
    const chat = useChatStore()
    expect(chat.setEpoch('run-a')).toBe(false) // first contact
    chat.addMessage(text(7))

    expect(chat.setEpoch('run-a')).toBe(true) // reconnect to same server
    expect(chat.lastSeq).toBe(7)

    expect(chat.setEpoch('run-b')).toBe(false) // server restarted: seq numbers restarted
    expect(chat.lastSeq).toBe(0)
  })

  it('does not recover from servers without epoch support', () => {
    const chat = useChatStore()
    expect(chat.setEpoch(undefined)).toBe(false)
    expect(chat.setEpoch(undefined)).toBe(false)
  })

  it('merges recovered messages in order, before newer live ones, without duplicates', () => {
    const chat = useChatStore()
    chat.addMessage(text(1))
    chat.addMessage(text(2))
    chat.addMessage({ id: 'me', content: 'reconnected', type: 'event', created: new Date() })
    chat.addMessage(text(6)) // arrived live after reconnecting

    chat.mergeHistory([text(3), text(4), text(5), text(6)])

    expect(chat.history.map((m) => m.seq ?? m.content)).toEqual([1, 2, 'reconnected', 3, 4, 5, 6])
    expect(chat.lastSeq).toBe(6)
  })

  it('keeps the author name when the author is no longer a member', () => {
    const chat = useChatStore()
    chat.mergeHistory([{ ...text(1), id: 'gone', displayname: 'Alice' }])
    expect(chat.history[0].displayname).toBe('Alice')
  })
})
