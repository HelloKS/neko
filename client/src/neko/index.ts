import type { ComponentPublicInstance } from 'vue'
import EventEmitter from 'eventemitter3'
import { BaseClient, BaseEvents } from './base'
import { Member } from './types'
import { EVENT } from './events'
import { accessor } from '~/store/accessor'

import {
  SystemMessagePayload,
  MemberListPayload,
  MemberDisconnectPayload,
  MemberPayload,
  ControlPayload,
  ControlTargetPayload,
  ChatPayload,
  ChatHistoryPayload,
  EmotePayload,
  ControlClipboardPayload,
  ScreenConfigurationsPayload,
  ScreenResolutionPayload,
  BroadcastStatusPayload,
  AdminTargetPayload,
  AdminLockMessage,
  SystemInitPayload,
  AdminLockResource,
  FileTransferListPayload,
} from './messages'

interface NekoEvents extends BaseEvents {}

// auto-reconnect backoff: 1s, 2s, 4s, ... capped at RECONNECT_MAX_DELAY
const RECONNECT_BASE_DELAY = 1000
const RECONNECT_MAX_DELAY = 30000
const RECONNECT_MAX_ATTEMPTS = 10

// system/disconnect messages after which reconnecting is still desired
const RECONNECTABLE_DISCONNECT_MESSAGES = ['server_shutdown']

export class NekoClient extends BaseClient implements EventEmitter<NekoEvents> {
  private $vue!: ComponentPublicInstance
  private $accessor!: typeof accessor
  private url!: string

  private _credentials?: { password: string; displayname: string }
  private _wasConnected = false
  private _noReconnect = false
  private _reconnectAttempts = 0
  private _reconnectTimer?: number
  // set on SYSTEM.INIT of a new session that can recover chat missed while away
  private _recoverChat = false

  get reconnecting() {
    return typeof this._reconnectTimer !== 'undefined'
  }

  init(vue: ComponentPublicInstance) {
    const url =
      import.meta.env.DEV // Vite statically replaces import.meta.env.* (DEV/PROD/MODE + VITE_* from .env.development)
        ? `ws://${location.host.split(':')[0]}:${import.meta.env.VITE_SERVER_PORT}/ws`
        : location.protocol.replace(/^http/, 'ws') + '//' + location.host + location.pathname.replace(/\/$/, '') + '/ws'

    this.initWithURL(vue, url)
  }

  initWithURL(vue: ComponentPublicInstance, url: string) {
    this.$vue = vue
    this.$accessor = vue.$accessor
    this.url = url
    // convert ws url to http url
    this.$vue.$http.defaults.baseURL = url.replace(/^ws/, 'http').replace(/\/ws$/, '')

    // When the network comes back or the tab becomes visible again (phones often
    // switch networks while the browser is in the background): drop a peer that
    // is already known to be broken and retry right away instead of waiting.
    const recover = () => {
      this.dropIfStale()
      this.reconnectNow()
    }
    window.addEventListener('online', recover)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') recover()
    })
  }

  private clearReconnect() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer)
      this._reconnectTimer = undefined
    }
  }

  private scheduleReconnect() {
    if (this._reconnectTimer || !this._credentials) return

    const delay = Math.min(RECONNECT_BASE_DELAY * 2 ** this._reconnectAttempts, RECONNECT_MAX_DELAY)
    this._reconnectAttempts++
    this.emit('debug', `reconnect attempt ${this._reconnectAttempts} in ${delay}ms`)

    this._reconnectTimer = window.setTimeout(() => {
      this._reconnectTimer = undefined
      this.reconnect()
    }, delay)
  }

  private reconnect() {
    if (!this._credentials || this.socketOpen) return
    const { password, displayname } = this._credentials
    this.connect(this.url, password, displayname)
  }

  private reconnectNow() {
    if (!this.reconnecting) return
    this.clearReconnect()
    this.reconnect()
  }

  // Chat history is kept across disconnects so a reconnect does not wipe the
  // conversation; it is only cleared on logout.
  private cleanup() {
    this.$accessor.setConnected(false)
    this.$accessor.remote.reset()
    this.$accessor.user.reset()
    this.$accessor.video.reset()
  }

  login(password: string, displayname: string) {
    this.clearReconnect()
    this._credentials = { password, displayname }
    this._wasConnected = false
    this._noReconnect = false
    this._reconnectAttempts = 0
    this.connect(this.url, password, displayname)
  }

  logout() {
    this.clearReconnect()
    this._credentials = undefined
    this._wasConnected = false
    this._noReconnect = true
    this.disconnect()
    this.cleanup()
    this.$accessor.chat.reset()
    this.$vue.$swal({
      title: this.$vue.$t('connection.logged_out'),
      icon: 'info',
      confirmButtonText: this.$vue.$t('connection.button_confirm') as string,
    })
  }

  /////////////////////////////
  // Internal Events
  /////////////////////////////
  protected [EVENT.RECONNECTING]() {
    this.$vue.$notify({
      group: 'neko',
      type: 'warning',
      title: this.$vue.$t('connection.reconnecting') as string,
      duration: 5000,
      speed: 1000,
    })
  }

  protected [EVENT.CONNECTING]() {
    this.$accessor.setConnnecting()
  }

  protected [EVENT.CONNECTED]() {
    this.clearReconnect()
    this._wasConnected = true
    this._reconnectAttempts = 0

    this.$accessor.user.setMember(this.id)
    this.$accessor.setConnected(true)

    if (this._recoverChat) {
      this._recoverChat = false
      this.$accessor.chat.addMessage({
        id: this.id,
        content: this.$vue.$t('connection.reconnected') as string,
        type: 'event',
        created: new Date(),
      })
      // ask for what was said while we were away (answered with chat/history)
      this.sendMessage(EVENT.CHAT.HISTORY, { since: this.$accessor.chat.lastSeq })
    }

    this.$vue.$notify({
      group: 'neko',
      clean: true,
    })

    this.$vue.$notify({
      group: 'neko',
      type: 'success',
      title: this.$vue.$t('connection.connected') as string,
      duration: 5000,
      speed: 1000,
    })
  }

  protected [EVENT.DISCONNECTED](reason?: Error) {
    const firstFailure = this._reconnectAttempts === 0
    this.cleanup()

    // only sessions that were connected before get retried, so a wrong password
    // or a rejected first login does not loop
    if (this._wasConnected && !this._noReconnect && this._credentials) {
      if (this._reconnectAttempts < RECONNECT_MAX_ATTEMPTS) {
        // keep the loader up (connect.vue skips its own auto-login while connecting)
        this.$accessor.setConnnecting()
        this.scheduleReconnect()

        if (firstFailure) {
          this.$vue.$notify({
            group: 'neko',
            type: 'warning',
            title: this.$vue.$t('connection.reconnecting') as string,
            text: reason ? reason.message : undefined,
            duration: 5000,
            speed: 1000,
          })
        }
        return
      }

      this.emit('warn', `giving up after ${this._reconnectAttempts} reconnect attempts`)
      this._wasConnected = false
      this._reconnectAttempts = 0
    }

    this.$vue.$notify({
      group: 'neko',
      type: 'error',
      title: this.$vue.$t('connection.disconnected') as string,
      text: reason ? reason.message : undefined,
      duration: 5000,
      speed: 1000,
    })
  }

  protected [EVENT.TRACK](event: RTCTrackEvent) {
    const { track, streams } = event
    if (track.kind === 'audio') {
      return
    }

    this.$accessor.video.addTrack([track, streams[0]])
    this.$accessor.video.setStream(0)
  }

  protected [EVENT.DATA]() {}

  /////////////////////////////
  // System Events
  /////////////////////////////
  protected [EVENT.SYSTEM.INIT]({
    implicit_hosting,
    locks,
    file_transfer,
    heartbeat_interval,
    chat_epoch,
  }: SystemInitPayload) {
    // missed messages can only be recovered from the same server run we last saw
    const sameServer = this.$accessor.chat.setEpoch(chat_epoch)
    this._recoverChat = sameServer && this.$accessor.chat.lastSeq > 0

    this.$accessor.remote.setImplicitHosting(implicit_hosting)
    this.$accessor.remote.setFileTransfer(file_transfer)

    for (const resource in locks) {
      this[EVENT.ADMIN.LOCK]({
        event: EVENT.ADMIN.LOCK,
        resource: resource as AdminLockResource,
        id: locks[resource],
      })
    }

    if (heartbeat_interval > 0) {
      if (this._ws_heartbeat) clearInterval(this._ws_heartbeat)
      this._ws_heartbeat = window.setInterval(() => this.sendMessage(EVENT.CLIENT.HEARTBEAT), heartbeat_interval * 1000)
    }
  }

  protected [EVENT.SYSTEM.DISCONNECT]({ message }: SystemMessagePayload) {
    // kicked / banned / invalid password etc. must not be retried
    if (!RECONNECTABLE_DISCONNECT_MESSAGES.includes(message)) {
      this._noReconnect = true
      this.clearReconnect()
    }

    if (message == 'kicked') {
      this.$accessor.logout()
      message = this.$vue.$t('connection.kicked') as string
    }

    this.onDisconnected(new Error(message))

    this.$vue.$swal({
      title: this.$vue.$t('connection.disconnected'),
      text: message,
      icon: 'error',
      confirmButtonText: this.$vue.$t('connection.button_confirm') as string,
    })
  }

  protected [EVENT.SYSTEM.ERROR]({ title, message }: SystemMessagePayload) {
    this.$vue.$swal({
      title,
      text: message,
      icon: 'error',
      confirmButtonText: this.$vue.$t('connection.button_confirm') as string,
    })
  }

  /////////////////////////////
  // Member Events
  /////////////////////////////
  protected [EVENT.MEMBER.LIST]({ members }: MemberListPayload) {
    this.$accessor.user.setMembers(members)
    this.$accessor.chat.newMessage({
      id: this.id,
      content: this.$vue.$t('notifications.connected', { name: '' }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.MEMBER.CONNECTED](member: MemberPayload) {
    this.$accessor.user.addMember(member)

    if (member.id !== this.id) {
      this.$accessor.chat.newMessage({
        id: member.id,
        content: this.$vue.$t('notifications.connected', { name: '' }) as string,
        type: 'event',
        created: new Date(),
      })
    }
  }

  protected [EVENT.MEMBER.DISCONNECTED]({ id }: MemberDisconnectPayload) {
    const member = this.member(id)
    if (!member) {
      return
    }

    this.$accessor.chat.newMessage({
      id: member.id,
      content: this.$vue.$t('notifications.disconnected', { name: '' }) as string,
      type: 'event',
      created: new Date(),
    })

    this.$accessor.user.delMember(id)
  }

  /////////////////////////////
  // Control Events
  /////////////////////////////
  protected [EVENT.CONTROL.LOCKED]({ id }: ControlPayload) {
    this.$accessor.remote.setHost(id)
    this.$accessor.remote.changeKeyboard()

    const member = this.member(id)
    if (!member) {
      return
    }

    if (this.id === id) {
      this.$vue.$notify({
        group: 'neko',
        type: 'info',
        title: this.$vue.$t('notifications.controls_taken', {
          name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
        }) as string,
        duration: 5000,
        speed: 1000,
      })
    }

    this.$accessor.chat.newMessage({
      id: member.id,
      content: this.$vue.$t('notifications.controls_taken', { name: '' }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.CONTROL.RELEASE]({ id }: ControlPayload) {
    this.$accessor.remote.reset()
    const member = this.member(id)
    if (!member) {
      return
    }

    if (this.id === id) {
      this.$vue.$notify({
        group: 'neko',
        type: 'info',
        title: this.$vue.$t('notifications.controls_released', {
          name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
        }) as string,
        duration: 5000,
        speed: 1000,
      })
    }

    this.$accessor.chat.newMessage({
      id: member.id,
      content: this.$vue.$t('notifications.controls_released', { name: '' }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.CONTROL.REQUEST]({ id }: ControlPayload) {
    const member = this.member(id)
    if (!member) {
      return
    }

    this.$vue.$notify({
      group: 'neko',
      type: 'info',
      title: this.$vue.$t('notifications.controls_has', { name: member.displayname }) as string,
      text: this.$vue.$t('notifications.controls_has_alt') as string,
      duration: 5000,
      speed: 1000,
    })
  }

  protected [EVENT.CONTROL.REQUESTING]({ id }: ControlPayload) {
    const member = this.member(id)
    if (!member || member.ignored) {
      return
    }

    this.$vue.$notify({
      group: 'neko',
      type: 'info',
      title: this.$vue.$t('notifications.controls_requesting', { name: member.displayname }) as string,
      duration: 5000,
      speed: 1000,
    })
  }

  protected [EVENT.CONTROL.GIVE]({ id, target }: ControlTargetPayload) {
    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.remote.setHost(member)
    this.$accessor.remote.changeKeyboard()

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.controls_given', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.CONTROL.CLIPBOARD]({ text }: ControlClipboardPayload) {
    this.$accessor.remote.setClipboard(text)
  }

  /////////////////////////////
  // Chat Events
  /////////////////////////////
  protected [EVENT.CHAT.MESSAGE]({ id, content, seq, displayname, created }: ChatPayload) {
    const member = this.member(id)
    if (!member || member.ignored) {
      // still advance past it, so a later recovery does not bring it back
      this.$accessor.chat.trackSeq(seq)
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content,
      type: 'text',
      created: created ? new Date(created) : new Date(),
      seq,
      displayname: displayname || member.displayname,
    })
  }

  protected [EVENT.CHAT.HISTORY]({ messages }: ChatHistoryPayload) {
    // authors may have left or reconnected under a new id; only skip ones we
    // know and ignore
    const recovered = (messages || []).filter((m) => !this.member(m.id)?.ignored)

    this.$accessor.chat.mergeHistory(
      recovered.map(({ id, content, seq, displayname, created }) => ({
        id,
        content,
        type: 'text' as const,
        created: created ? new Date(created) : new Date(),
        seq,
        displayname,
      })),
    )
  }

  protected [EVENT.CHAT.EMOTE]({ id, emote }: EmotePayload) {
    const member = this.member(id)
    if (!member || member.ignored) {
      return
    }

    this.$accessor.chat.newEmote({ type: emote })
  }

  /////////////////////////////
  // File Transfer Events
  /////////////////////////////
  protected [EVENT.FILETRANSFER.LIST]({ cwd, files }: FileTransferListPayload) {
    this.$accessor.files.setCwd(cwd)
    this.$accessor.files.setFileList(files)
  }

  /////////////////////////////
  // Screen Events
  /////////////////////////////
  protected [EVENT.SCREEN.CONFIGURATIONS]({ configurations }: ScreenConfigurationsPayload) {
    this.$accessor.video.setConfigurations(configurations)
  }

  protected [EVENT.SCREEN.RESOLUTION]({ id, width, height, rate }: ScreenResolutionPayload) {
    this.$accessor.video.setResolution({ width, height, rate })

    if (!id) {
      return
    }

    const member = this.member(id)
    if (!member || member.ignored) {
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.resolution', {
        width: width,
        height: height,
        rate: rate,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  /////////////////////////////
  // Broadcast Events
  /////////////////////////////
  protected [EVENT.BROADCAST.STATUS](payload: BroadcastStatusPayload) {
    this.$accessor.settings.broadcastStatus(payload)
  }

  /////////////////////////////
  // Admin Events
  /////////////////////////////
  protected [EVENT.ADMIN.BAN]({ id, target }: AdminTargetPayload) {
    if (!target) {
      return
    }

    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.banned', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.KICK]({ id, target }: AdminTargetPayload) {
    if (!target) {
      return
    }

    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.kicked', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.MUTE]({ id, target }: AdminTargetPayload) {
    if (!target) {
      return
    }

    this.$accessor.user.setMuted({ id: target, muted: true })

    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.muted', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.UNMUTE]({ id, target }: AdminTargetPayload) {
    if (!target) {
      return
    }

    this.$accessor.user.setMuted({ id: target, muted: false })

    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.unmuted', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.LOCK]({ id, resource }: AdminLockMessage) {
    this.$accessor.setLocked(resource)

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t(`locks.${resource}.notif_locked`) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.UNLOCK]({ id, resource }: AdminLockMessage) {
    this.$accessor.setUnlocked(resource)

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t(`locks.${resource}.notif_unlocked`) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.CONTROL]({ id, target }: AdminTargetPayload) {
    this.$accessor.remote.setHost(id)
    this.$accessor.remote.changeKeyboard()

    if (!target) {
      this.$accessor.chat.newMessage({
        id,
        content: this.$vue.$t('notifications.controls_taken_force') as string,
        type: 'event',
        created: new Date(),
      })
      return
    }

    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.controls_taken_steal', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.RELEASE]({ id, target }: AdminTargetPayload) {
    this.$accessor.remote.reset()
    if (!target) {
      this.$accessor.chat.newMessage({
        id,
        content: this.$vue.$t('notifications.controls_released_force') as string,
        type: 'event',
        created: new Date(),
      })
      return
    }

    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.controls_released_steal', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  protected [EVENT.ADMIN.GIVE]({ id, target }: AdminTargetPayload) {
    if (!target) {
      return
    }

    const member = this.member(target)
    if (!member) {
      return
    }

    this.$accessor.remote.setHost(member)
    this.$accessor.remote.changeKeyboard()

    this.$accessor.chat.newMessage({
      id,
      content: this.$vue.$t('notifications.controls_given', {
        name: member.id == this.id && this.$vue.$te('you') ? this.$vue.$t('you') : member.displayname,
      }) as string,
      type: 'event',
      created: new Date(),
    })
  }

  // Utilities
  protected member(id: string): Member | undefined {
    return this.$accessor.user.members[id]
  }
}
