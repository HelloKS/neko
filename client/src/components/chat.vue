<template>
  <div class="chat">
    <div class="chat-history" ref="history" @scroll.passive="onScroll">
      <ul class="chat-list" ref="list" @click="onClick">
        <template v-for="(message, index) in history" :key="message.uid">
          <li
            class="message"
            v-if="message.type === 'text'"
            :class="{
              bulk: index > 0 && history[index - 1].id == message.id && history[index - 1].type === 'text',
            }"
          >
            <div
            class="author"
            @contextmenu.stop.prevent="onContext($event, { member: member(message.id) })"
            v-longpress="(e: MouseEvent) => onContext(e, { member: member(message.id) })"
          >
              <neko-avatar class="avatar" :seed="authorName(message)" :size="40" />
            </div>
            <div class="content">
              <div class="content-head">
                <span>{{ authorName(message) }}</span>
                <span class="timestamp">{{ timestamp(message.created) }}</span>
              </div>
              <neko-markdown class="content-body" :source="message.content" />
            </div>
          </li>
          <li class="event" v-if="message.type === 'event'">
            <div
              class="content"
              v-tooltip="{
                content: timestamp(message.created),
                placement: 'left',
                distance: 3,
              }"
            >
              <strong v-if="message.id === id && $te('you')">{{ $t('you') }}</strong>
              <strong v-else>{{ authorName(message) }}</strong>
              {{ message.content }}
            </div>
          </li>
        </template>
      </ul>
    </div>
    <neko-context ref="context" />
    <div v-if="!stickToBottom" class="chat-scroll-to-bottom">
      <i class="fas fa-angle-double-down" @click="scrollToBottom" />
    </div>
    <div v-if="!muted" class="chat-send">
      <div class="accent" />
      <div class="text-container">
        <textarea ref="input" :placeholder="$t('send_a_message')" @keydown="onKeyDown" v-model="content" />
        <neko-emoji v-if="emoji" @picked="onEmojiPicked" @done="emoji = false" />
        <li>
          <i class="emoji-menu fas fa-laugh" @click.stop.prevent="onEmoji"></i>
          <label for="imgInput">
            <i class="emoji-menu fas fa-image"></i>
          </label>
          <input id="imgInput" type="file" accept="image/*" @change="onImage">
          <canvas ref="imageCanvas"></canvas>
        </li>
      </div>
      <input ref="hinput" type="text"/>
    </div>
  </div>
</template>

<style lang="scss" scoped>
  .chat {
    position: relative; // anchor for .chat-scroll-to-bottom
    flex: 1;
    flex-direction: column;
    display: flex;
    max-height: 100%;
    max-width: 100%;
    overflow-x: hidden;

    .chat-history {
      flex: 1;
      overflow-y: scroll;
      overflow-x: hidden;
      max-width: 100%;
      scrollbar-width: thin;
      scrollbar-color: $background-tertiary transparent;

      &::-webkit-scrollbar {
        width: 8px;
      }

      &::-webkit-scrollbar-track {
        background-color: transparent;
      }

      &::-webkit-scrollbar-thumb {
        background-color: $background-tertiary;
        border: 2px solid $background-primary;
        border-radius: 4px;
      }

      &::-webkit-scrollbar-thumb:hover {
        background-color: $background-floating;
      }

      :deep(*)::selection {
        background: $text-link;
      }

      li {
        flex: 1;
        border-top: 1px solid var(--border-color);
        padding: 10px 5px 0px 10px;
        display: flex;
        flex-direction: row;
        flex-wrap: nowrap;
        overflow: hidden;
        user-select: text;
        word-wrap: break-word;

        &.message {
          padding-top: 15px;
          font-size: 16px;

          .author {
            -webkit-touch-callout: none; // long-press opens our menu, not the iOS callout
            flex-grow: 0;
            flex-shrink: 0;
            overflow: hidden;
            width: 40px;
            height: 40px;
            border-radius: 50%;
            background: $style-primary;
            margin-right: 10px;

            .avatar {
              width: 100%;
            }
          }

          .content {
            flex: 1;
            display: flex;
            flex-direction: column;
            box-sizing: border-box;
            word-wrap: break-word;
            min-width: 0;

            .content-head {
              cursor: default;
              width: 100%;
              margin-bottom: 3px;
              display: block;

              span {
                display: inline-block;
                color: $text-normal;
                font-weight: 500;
              }

              .timestamp {
                color: $text-muted;
                font-size: 0.7rem;
                font-weight: 500;
                margin-left: 0.3rem;
                line-height: 12px;

                &::first-letter {
                  text-transform: uppercase;
                }
              }
            }

            :deep(.content-body) {
              color: $text-normal;
              line-height: 22px;
              word-wrap: break-word;
              overflow-wrap: break-word;

              a {
                color: $text-link;
              }

              // bound image size so oversized images cannot break the layout
              img {
                display: block;
                max-width: 100%;
                max-height: 200px;
                object-fit: contain;
              }

              strong {
                font-weight: 800;
              }

              em {
                font-style: italic;
              }

              blockquote {
                border-left: 3px $background-accent solid;
                padding-left: 3px;
              }

              span {
                &.spoiler {
                  background: $background-tertiary;
                  padding: 0 2px;
                  border-radius: 4px;
                  cursor: pointer;

                  span {
                    opacity: 0;
                  }
                }

                &.spoiler.active {
                  background: $background-secondary;
                  cursor: default;

                  span {
                    opacity: 1;
                  }
                }
              }

              code {
                font-family: Consolas, Andale Mono WT, Andale Mono, Lucida Console, Lucida Sans Typewriter,
                  DejaVu Sans Mono, Bitstream Vera Sans Mono, Liberation Mono, Nimbus Mono L, Monaco, Courier New,
                  Courier, monospace;
                background: $background-secondary;
                border-radius: 3px;
                padding: 0 3px;
                font-size: 0.875rem;
                line-height: 1.125rem;
                text-indent: 0;
                white-space: pre-wrap;
              }

              pre {
                flex: 1;
                color: $interactive-normal;
                border: 1px solid $background-tertiary;
                background: $background-secondary;
                padding: 8px 6px;
                margin: 4px 0;
                border-radius: 4px;
                display: block;
                flex: 1;

                code {
                  display: block;
                }
              }
            }
          }

          &.bulk {
            padding-top: 0px;

            .author {
              visibility: hidden;
              height: 0;
            }

            .content-head {
              display: none;
            }
          }
        }

        &.event {
          color: $text-muted;
          cursor: default;

          .content {
            min-width: 0;
            box-sizing: border-box;
            word-wrap: break-word;
            display: inline-block;
            vertical-align: baseline;
            line-height: 20px;

            strong {
              font-weight: 600;
            }

            i {
              font-style: italic;
              font-size: 10px;
            }
          }
        }
      }
    }

    //make .chat-scroll-to-bottom as floating button right above .chat-send
    .chat-scroll-to-bottom {
      position: absolute;
      bottom: 100px;
      right: 20px;
      z-index: 1;
      cursor: pointer;
      color: $text-muted;
      font-size: 20px;
      transition: color 0.2s ease-in-out;

      @include touch {
        right: 12px;
        width: $touch-target;
        height: $touch-target;
        line-height: $touch-target;
        text-align: center;
        font-size: 24px;
        border-radius: 50%;
        background: rgba($color: $background-floating, $alpha: 0.8);
      }

      &:hover {
        color: $text-normal;
      }
    }

    .chat-send {
      flex-shrink: 0;
      height: 80px;
      max-height: 80px;
      padding: 0 10px 10px 10px;
      flex-direction: column;
      display: flex;

      .accent {
        width: 100%;
        height: 1px;
        background: rgba($color: #fff, $alpha: 0.05);
        margin: 5px 0 10px 0;
      }

      input {
          height: 0;
          opacity: 0;
          font-size: 16px;
          pointer-events: none;
        }

      .text-container {
        flex: 1;
        width: 100%;
        height: 100%;
        background-color: rgba($color: #fff, $alpha: 0.05);
        border-radius: 5px;
        position: relative;
        display: flex;
        
        li {
          display: inline-block;
        }

        .emoji-menu {
          width: 20px;
          height: 20px;
          font-size: 20px;
          margin: 8px 5px 0 0;
          cursor: pointer;
        }

        input {
          display: none;
        }

        canvas {
          display: none;
        }

        .clear-button {
          width: 20px;
          height: 20px;
          font-size: 20px;
          margin: 8px 5px 0 0;
          cursor: pointer;
        }

        textarea {
          flex: 1;
          font-family: $text-family;
          border: none;
          caret-color: $text-normal;
          color: $text-normal;
          resize: none;
          margin: 5px;
          background-color: transparent;
          scrollbar-width: thin;
          scrollbar-color: $background-tertiary transparent;

          &::placeholder {
            color: $text-muted;
          }

          &::-webkit-scrollbar {
            width: 4px;
          }

          &::-webkit-scrollbar-track {
            background-color: transparent;
          }

          &::-webkit-scrollbar-thumb {
            background-color: $background-tertiary;
            border-radius: 4px;
          }

          &::-webkit-scrollbar-thumb:hover {
            background-color: $background-floating;
          }

          &::selection {
            background: $text-link;
          }
        }

      }
    }
  }
</style>

<script lang="ts">
  import { defineComponent } from 'vue'
  import { formatRelative } from 'date-fns'

  import { Member } from '~/neko/types'
  import { isTouch } from '~/utils/layout'
  import { longpress } from '~/utils/longpress'

  import Markdown from './markdown'
  import Content from './context.vue'
  import Emoji from './emoji.vue'
  import Avatar from './avatar.vue'

  const length = 512 // max length of message
  const STICK_THRESHOLD = 50 // px from the bottom that still counts as "at the bottom"

  export default defineComponent({
    name: 'neko-chat',
    directives: { longpress },
    components: {
      'neko-markdown': Markdown,
      'neko-context': Content,
      'neko-emoji': Emoji,
      'neko-avatar': Avatar,
    },
    data() {
      return {
        emoji: false,
        content: '',
        // follow new content while the user is (near) the bottom of the history
        stickToBottom: true,
        lastScrollTop: 0,
        observer: undefined as ResizeObserver | undefined,
      }
    },
    computed: {
      id() {
        return this.$accessor.user.id
      },
      muted() {
        return this.$accessor.user.muted
      },
      history() {
        return this.$accessor.chat.history
      },
    },
    watch: {
      history() {
        // The ResizeObserver keeps the view pinned as content grows (including late
        // image loads); this is a fallback for environments without it.
        this.$nextTick(() => {
          if (this.stickToBottom) {
            this.scrollToBottom()
          }
        })
      },
      muted(muted: boolean) {
        if (muted) {
          this.content = ''
        }
      },
    },
    methods: {
      _input() {
        return this.$refs.input as HTMLTextAreaElement
      },
      _hinput() {
        return this.$refs.hinput as HTMLInputElement
      },
      _history() {
        return this.$refs.history as HTMLElement
      },
      _context() {
        return this.$refs.context as any
      },
      member(id: string) {
        return this.$accessor.user.members[id] || { id, displayname: this.$t('somebody') }
      },
      // current name if the author is still here, else the name captured when the
      // message arrived (authors get a new id when they reconnect)
      authorName(message: { id: string; displayname?: string }) {
        return (
          this.$accessor.user.members[message.id]?.displayname || message.displayname || (this.$t('somebody') as string)
        )
      },
      timestamp(time: Date) {
        const str = formatRelative(time, new Date())
        return `${str.charAt(0).toUpperCase()}${str.slice(1)}`
      },
      onImage(e: any) {
        let selectedFile = e.target.files[0]
        // reset so picking the same file again still fires change
        e.target.value = ''
        const imageCanvas = this.$refs.imageCanvas as HTMLCanvasElement
        const ctx = imageCanvas.getContext('2d')

        if (!selectedFile) {
          return
        }

        const reader = new FileReader()
        reader.onload = (e: ProgressEvent<FileReader>) => {
          const img = new Image()
          img.onload = () => {
            const maxHeight = 100 // 최대 세로 픽셀
            const maxWidth = 400 // 최대 가로 픽셀
            // 비율 유지하며 두 제한 안에 들어오도록 축소 (확대는 하지 않음)
            const scale = Math.min(1, maxHeight / img.height, maxWidth / img.width)
            const newWidth = Math.round(img.width * scale)
            const newHeight = Math.round(img.height * scale)

            imageCanvas.width = newWidth
            imageCanvas.height = newHeight

            ctx?.clearRect(0, 0, newWidth, newHeight)
            ctx?.drawImage(img, 0, 0, newWidth, newHeight)

            const base64Image = imageCanvas.toDataURL('image/jpeg', 0.8)

            this.$accessor.chat.sendMessage('img[[' + base64Image + ']]')
          }

          img.src = e.target!.result as string
        }
        reader.readAsDataURL(selectedFile)
      },
      onEmoji() {
        this.emoji = !this.emoji
        // on phones focusing opens the on-screen keyboard, which would cover the picker
        if (!isTouch()) {
          this._input().focus()
        }
      },
      onEmojiPicked(emoji: string) {
        const text = `:${emoji}:`
        if (this._input().selectionStart || this._input().selectionStart === 0) {
          var startPos = this._input().selectionStart
          var endPos = this._input().selectionEnd
          this.content = this.content.substring(0, startPos) + text + this.content.substring(endPos, this.content.length)
          this.$nextTick(() => {
            this._input().selectionStart = startPos + text.length
            this._input().selectionEnd = startPos + text.length
          })
        } else {
          this.content += text
        }
        if (!isTouch()) {
          this._input().focus()
        }
        this.emoji = false
      },
      onContext(event: MouseEvent, { member }: { member: Member }) {
        if (member.id === this.id) {
          return
        }
        this._context().open(event, { member })
      },
      onClick(event: { target?: HTMLElement; preventDefault(): void }) {
        const { target } = event
        if (!target) {
          return
        }

        if (target.tagName.toLowerCase() === 'span' && target.classList.contains('spoiler')) {
          target.classList.add('active')
          event.preventDefault()
        }

        if (!target.parentElement) {
          return
        }

        if (target.parentElement.tagName.toLowerCase() === 'span' && target.parentElement.classList.contains('spoiler')) {
          target.parentElement.classList.add('active')
          event.preventDefault()
        }
      },
      onKeyDown(event: KeyboardEvent) {
        // Do nothing if user is muted by admin
        if (this.muted) {
          return
        }

        // Workaround: ignore IME composing event
        if (event.isComposing || event.key === 'Process') {
          return
        }

        if (event.key === 'Enter' && !event.shiftKey) {
          // Prevent enter keypress event
          event.preventDefault()

          // Workaround: iOS IME CJK compositing buffer bug
          this._hinput().focus()
          this._input().focus()

          // Check if text is empty
          if (this.content.length === 0) {
            return
          }

          // Cut message if it's over limit and notify to user
          if (this.content.length > length) {
            this.content = this.content.substring(0, length)
            return
          }

          // keep the text if the connection is down, so nothing typed is lost
          if (!this.$accessor.chat.sendMessage(this.content)) {
            this.$notify({
              group: 'neko',
              type: 'warning',
              title: this.$t('connection.send_failed') as string,
              duration: 3000,
              speed: 1000,
            })
            return
          }

          // own message arrives back from the server later; make sure we follow it
          this.content = ''
          this.scrollToBottom()

          return
        }
      },
      isNearBottom() {
        const el = this._history()
        return el.scrollTop + el.clientHeight >= el.scrollHeight - STICK_THRESHOLD
      },
      onScroll() {
        // Only an upward scroll may unpin. Our own programmatic scrolls always move
        // down, and content can grow again before their scroll event is dispatched,
        // so judging those by distance-from-bottom would unpin by mistake.
        const top = this._history().scrollTop
        if (this.isNearBottom()) {
          this.stickToBottom = true
        } else if (top < this.lastScrollTop) {
          this.stickToBottom = false
        }
        this.lastScrollTop = top
      },
      scrollToBottom() {
        this.stickToBottom = true
        const el = this._history()
        if (el) {
          el.scrollTop = el.scrollHeight
        }
      },
    },
    mounted() {
      // Any size change of the viewport or the content (new messages, images that
      // finish loading later, chat input appearing) re-pins the view while sticky.
      if (typeof ResizeObserver !== 'undefined') {
        this.observer = new ResizeObserver(() => {
          if (this.stickToBottom) {
            this.scrollToBottom()
          }
        })
        this.observer.observe(this._history())
        this.observer.observe(this.$refs.list as HTMLElement)
      }

      this.$nextTick(() => {
        this.scrollToBottom()
      })
    },
    beforeUnmount() {
      this.observer?.disconnect()
      this.observer = undefined
    },
  })
</script>

