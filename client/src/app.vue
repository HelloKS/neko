<template>
  <div id="neko" :class="{ 'chat-only': chatOnly, 'no-side': !showSide }">
    <template v-if="!$client.supported">
      <neko-unsupported />
    </template>
    <template v-else>
      <main v-if="!chatOnly" class="neko-main">
        <div v-if="!videoOnly" class="header-container">
          <neko-header />
        </div>
        <div class="video-container">
          <neko-video
            ref="video"
            :hideControls="hideControls"
            :extraControls="isEmbedMode"
            @control-attempt="controlAttempt"
          />
        </div>
        <div v-if="!videoOnly && !hideControls" class="room-container">
          <div class="room-menu">
            <div class="settings">
              <neko-menu />
            </div>
            <div v-if="!chatOnly" class="controls">
              <neko-controls :shakeKbd="shakeKbd" />
            </div>
            <div class="emotes">
              <neko-emotes />
            </div>
          </div>
        </div>
      </main>
      <neko-side v-if="showSide" />
      <neko-connect v-if="!connected" />
      <neko-about v-if="about" />
      <notifications
        v-if="!videoOnly || !chatOnly"
        group="neko"
        position="top left"
        style="top: 50px; pointer-events: none"
        :ignoreDuplicates="true"
      />
    </template>
  </div>
</template>

<style lang="scss">
  // Layout modes (see _variables.scss): default = video left / side right,
  // stacked = phone portrait (video on top, side below),
  // compact = phone landscape (side by side, slimmer bars).
  #neko {
    position: relative;
    width: 100dvw;
    height: 100dvh;
    flex-direction: row;
    display: flex;

    .neko-main {
      flex: 1 1 auto;
      min-width: 0;
      min-height: 0;
      max-width: 100%;
      flex-direction: column;
      display: flex;
      overflow: hidden;

      .header-container {
        background: $background-tertiary;
        height: $menu-height;
        flex-shrink: 0;
        display: flex;
      }

      .video-container {
        background: rgba($color: #000, $alpha: 0.4);
        max-width: 100%;
        flex: 1 1 auto;
        min-height: 0;
        display: flex;
      }

      .room-container {
        background: $background-tertiary;
        height: $controls-height;
        max-width: 100%;
        flex-shrink: 0;
        flex-direction: column;
        display: flex;
        overflow-x: auto;

        .room-menu {
          max-width: 100%;
          flex: 1;
          display: flex;
          align-items: center;

          .settings {
            margin-left: 10px;
            flex: 1;
            justify-content: flex-start;
            align-items: center;
            display: flex;
          }

          .controls {
            flex: 1;
            justify-content: center;
            align-items: center;
            display: flex;
          }

          .emotes {
            margin-right: 10px;
            flex: 1;
            justify-content: flex-end;
            align-items: center;
            display: flex;
          }

          ul {
            white-space: nowrap;
          }
        }
      }
    }

    // side panel never takes more than about half of the width
    .neko-menu {
      max-width: 45%;
    }

    @include compact {
      .neko-main {
        .header-container {
          height: $menu-height-compact;
        }

        .room-container {
          height: $controls-height-compact;
        }
      }

      .neko-menu {
        width: $side-width-compact;
      }
    }

    @include stacked {
      flex-direction: column;

      .neko-main {
        // only as tall as header + 16:9 video + controls; the side panel gets the rest
        flex: 0 0 auto;

        .video-container {
          flex: none;
          width: 100%;
          height: auto; // index.html sets height: 100% (iOS workaround), which would defeat aspect-ratio
          aspect-ratio: 16 / 9;
        }

        .room-container {
          height: auto;
          min-height: $controls-height;
          overflow-x: visible;

          .room-menu {
            flex-wrap: wrap;
            justify-content: center;
            padding: 4px 0;

            .settings,
            .controls,
            .emotes {
              flex: 1 0 auto;
            }
          }
        }
      }

      // without a side panel, let the video use the whole screen
      &.no-side .neko-main {
        flex: 1 1 auto;

        .video-container {
          flex: 1 1 auto;
          aspect-ratio: auto;
        }
      }

      .neko-menu {
        flex: 1 1 auto;
        min-height: 0;
        width: 100%;
        max-width: 100%;
      }
    }
  }

  #neko.chat-only {
    flex-direction: column;

    .neko-menu {
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100%;
    }
  }
</style>

<script lang="ts">
  import { defineComponent } from 'vue'

  import Connect from '~/components/connect.vue'
  import Video from '~/components/video.vue'
  import Menu from '~/components/menu.vue'
  import Side from '~/components/side.vue'
  import Controls from '~/components/controls.vue'
  import Emotes from '~/components/emotes.vue'
  import About from '~/components/about.vue'
  import Header from '~/components/header.vue'
  import Unsupported from '~/components/unsupported.vue'

  export default defineComponent({
    name: 'neko',
    components: {
      'neko-connect': Connect,
      'neko-video': Video,
      'neko-menu': Menu,
      'neko-side': Side,
      'neko-controls': Controls,
      'neko-emotes': Emotes,
      'neko-about': About,
      'neko-header': Header,
      'neko-unsupported': Unsupported,
    },
    data() {
      return {
        shakeKbd: false,
      }
    },
    computed: {
      volume() {
        const numberParam = parseFloat(new URL(location.href).searchParams.get('volume') || '1.0')
        return Math.max(0.0, Math.min(!isNaN(numberParam) ? numberParam * 100 : 100, 100))
      },
      isCastMode() {
        return !!new URL(location.href).searchParams.get('cast')
      },
      isChatMode() {
        return !!new URL(location.href).searchParams.get('chat')
      },
      isEmbedMode() {
        return !!new URL(location.href).searchParams.get('embed')
      },
      hideControls() {
        return this.isCastMode
      },
      chatOnly() {
        return this.isChatMode
      },
      videoOnly() {
        return this.isCastMode || this.isEmbedMode
      },
      about() {
        return this.$accessor.client.about
      },
      side() {
        return this.$accessor.client.side
      },
      showSide() {
        return this.chatOnly || (!this.videoOnly && this.side)
      },
      connected() {
        return this.$accessor.connected
      },
    },
    watch: {
      volume: {
        immediate: true,
        handler(volume: number) {
          this.$accessor.video.setVolume(volume)
        },
      },
      hideControls: {
        immediate: true,
        handler(enabled: boolean) {
          if (enabled) {
            this.$accessor.video.setMuted(false)
            this.$accessor.settings.setSound(false)
          }
        },
      },
      chatOnly: {
        immediate: true,
        handler(enabled: boolean) {
          if (enabled) {
            this.$accessor.video.reset()
          }
        },
      },
    },
    methods: {
      controlAttempt() {
        if (this.shakeKbd || this.$accessor.remote.hosted) return

        this.shakeKbd = true
        window.setTimeout(() => (this.shakeKbd = false), 5000)
      },
    },
    created() {
      ;(this as any).$client.init(this)
      this.$accessor.initialise()
    },
  })
</script>

