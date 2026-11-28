import { defineStore } from 'pinia'
import { makeid } from '~/utils'
import { EVENT } from '~/neko/events'
import { useRootStore } from './index'
import { useSettingsStore } from './settings'
import { useUserStore } from './user'

interface Emote {
  type: string
}

interface Emotes {
  [id: string]: Emote
}

export interface Message {
  uid: number // stable per-message key for rendering
  id: string // member (session) id; changes when that member reconnects
  content: string
  created: Date
  type: 'text' | 'event'
  // author name captured when the message arrived, so it still renders after
  // the author's session (and our member list) is gone, e.g. after reconnecting
  displayname?: string
  seq?: number // server sequence number (text messages from newer servers)
}

export type NewMessage = Omit<Message, 'uid'>

// keep only the most recent messages
const HISTORY_LIMIT = 200

let nextUid = 0

export const useChatStore = defineStore('chat', {
  state: () => ({
    history: [] as Message[],
    emotes: {} as Emotes,
    texts: 0,
    // highest server sequence number seen, to ask for missed messages after reconnecting
    lastSeq: 0,
    // server run the sequence numbers belong to
    epoch: '',
  }),

  getters: {
    //
  },

  actions: {
    addMessage(message: NewMessage) {
      if (message.type == 'text') {
        this.texts++
      }

      this.history = this.history.concat([this.complete(message)]).slice(-HISTORY_LIMIT)
      this.trackSeq(message.seq)
    },

    complete(message: NewMessage): Message {
      return {
        ...message,
        displayname: message.displayname ?? useUserStore().members[message.id]?.displayname,
        uid: nextUid++,
      }
    },

    trackSeq(seq?: number) {
      if (seq && seq > this.lastSeq) {
        this.lastSeq = seq
      }
    },

    // Remember which server run we talk to. Returns whether our sequence numbers
    // are still meaningful (same run), i.e. whether missed messages can be recovered.
    setEpoch(epoch?: string): boolean {
      const same = !!epoch && epoch === this.epoch
      if (!same) {
        this.epoch = epoch ?? ''
        this.lastSeq = 0
      }
      return same
    },

    // Insert messages recovered after a reconnect in sequence order, skipping any
    // we already have (some may also have arrived live in the meantime).
    mergeHistory(messages: NewMessage[]) {
      const known = new Set(this.history.map((m) => m.seq).filter((seq) => seq !== undefined))
      const history = [...this.history]

      for (const message of messages) {
        if (message.seq === undefined || known.has(message.seq)) continue
        known.add(message.seq)

        const before = history.findIndex((m) => m.seq !== undefined && m.seq > message.seq!)
        const entry = this.complete(message)
        if (before === -1) {
          history.push(entry)
        } else {
          history.splice(before, 0, entry)
        }

        this.texts++
        this.trackSeq(message.seq)
      }

      this.history = history.slice(-HISTORY_LIMIT)
    },

    addEmote({ id, emote }: { id: string; emote: Emote }) {
      this.emotes = {
        ...this.emotes,
        [id]: emote,
      }
    },

    delEmote(id: string) {
      const emotes = {
        ...this.emotes,
      }
      delete emotes[id]
      this.emotes = emotes
    },

    reset() {
      this.emotes = {}
      this.history = []
      this.texts = 0
      this.lastSeq = 0
      this.epoch = ''
    },

    newEmote(emote: Emote) {
      if (useSettingsStore().ignore_emotes || document.visibilityState === 'hidden') {
        return
      }

      const id = makeid(10)
      this.addEmote({ id, emote })
    },

    newMessage(message: NewMessage) {
      if (useSettingsStore().chat_sound) {
        new Audio('chat.mp3').play().catch(console.error)
      }
      this.addMessage(message)
    },

    // returns false when the message was not sent (e.g. connection dropped),
    // so the caller can keep what the user typed
    sendMessage(content: string): boolean {
      if (!useRootStore().connected || useUserStore().muted) {
        return false
      }
      return $client.sendMessage(EVENT.CHAT.MESSAGE, { content })
    },

    sendEmote(emote: string) {
      if (!useRootStore().connected || useUserStore().muted) {
        return
      }
      $client.sendMessage(EVENT.CHAT.EMOTE, { emote })
    },
  },
})
