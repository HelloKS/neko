<template>
  <div class="header">
    <a href="https://github.com/m1k1o/neko" title="Github repository" target="_blank" class="neko">
      <img src="@/assets/images/logo.svg" alt="n.eko" />
      <span><b>n</b>.eko+</span>
    </a>
    <ul class="menu">
      <li>
        <i
          :class="[{ disabled: !admin }, { locked: isLocked('control') }, 'fas', 'fa-mouse']"
          @click="toggleLock('control')"
          v-tooltip="{
            content: lockedTooltip('control'),
            placement: 'bottom',
            distance: 5,
            delay: { show: 300, hide: 100 },
          }"
        />
      </li>
      <li>
        <i
          :class="[{ disabled: !admin }, { locked: isLocked('login') }, locked ? 'fa-lock' : 'fa-lock-open', 'fas']"
          @click="toggleLock('login')"
          v-tooltip="{
            content: lockedTooltip('login'),
            placement: 'bottom',
            distance: 5,
            delay: { show: 300, hide: 100 },
          }"
        />
      </li>
      <li v-if="fileTransfer">
        <i
          :class="[{ disabled: !admin }, { locked: isLocked('file_transfer') }, 'fas', 'fa-file']"
          @click="toggleLock('file_transfer')"
          v-tooltip="{
            content: lockedTooltip('file_transfer'),
            placement: 'bottom',
            distance: 5,
            delay: { show: 300, hide: 100 },
          }"
        />
      </li>
      <li>
        <span v-if="showBadge" class="badge">&bull;</span>
        <i class="fas fa-bars toggle" @click="toggleMenu" />
      </li>
    </ul>
  </div>
</template>

<style lang="scss" scoped>
  .header {
    flex: 1;
    display: flex;
    flex-direction: row;
    align-items: center;

    .neko {
      flex: 1;
      display: flex;
      justify-content: flex-start;
      align-items: center;
      width: 150px;
      margin-left: 20px;
      color: $text-normal;
      text-decoration: none;

      img {
        display: block;
        float: left;
        height: 30px;
        margin-right: 10px;
      }

      span {
        font-size: 30px;
        line-height: 30px;

        b {
          font-weight: 900;
        }
      }

      @include mobile {
        width: auto;
        margin-left: 10px;

        img {
          height: 24px;
          margin-right: 6px;
        }

        span {
          font-size: 22px;
          line-height: 24px;
        }
      }

      // very narrow phones: keep the logo, drop the wordmark
      @media (max-width: 359.98px) {
        span {
          display: none;
        }
      }
    }

    .menu {
      justify-self: flex-end;
      margin-right: 10px;
      white-space: nowrap;

      li {
        display: inline-block;
        margin-right: 10px;

        i {
          display: block;
          width: 30px;
          height: 30px;
          text-align: center;
          line-height: 32px;
          border-radius: 3px;
          cursor: pointer;
        }

        .disabled {
          cursor: default;
          opacity: 0.8;
        }

        .locked {
          color: rgba($color: $style-error, $alpha: 0.5);
        }

        .toggle {
          background: $background-primary;
        }

        .badge {
          position: absolute;
          background: red;
          font-weight: bold;
          font-size: 1.25em;
          border-radius: 50%;
          width: 20px;
          height: 20px;
          text-align: center;
          line-height: 20px;
          pointer-events: none;

          transform: translate(-50%, -25%) scale(1);
          box-shadow: 0 0 0 0 rgba(0, 0, 0, 1);
          animation: badger-pulse 2s infinite;
        }

        @keyframes badger-pulse {
          0% {
            transform: translate(-50%, -25%) scale(0.85);
            box-shadow: 0 0 0 0 rgba(0, 0, 0, 0.7);
          }

          70% {
            transform: translate(-50%, -25%) scale(1);
            box-shadow: 0 0 0 10px rgba(0, 0, 0, 0);
          }

          100% {
            transform: translate(-50%, -25%) scale(0.85);
            box-shadow: 0 0 0 0 rgba(0, 0, 0, 0);
          }
        }
      }
    }
  }
</style>

<script lang="ts">
  import { defineComponent } from 'vue'
  import { AdminLockResource } from '~/neko/messages'

  export default defineComponent({
    name: 'neko-settings',
    data() {
      return {
        readTexts: 0,
      }
    },
    computed: {
      admin() {
        return this.$accessor.user.admin
      },
      locked() {
        return this.$accessor.locked
      },
      side() {
        return this.$accessor.client.side
      },
      texts() {
        return this.$accessor.chat.texts
      },
      showBadge() {
        return !this.side && this.readTexts != this.texts
      },
      fileTransfer() {
        return this.$accessor.remote.fileTransfer
      },
    },
    methods: {
      toggleLock(resource: AdminLockResource) {
        this.$accessor.toggleLock(resource)
      },
      isLocked(resource: AdminLockResource): boolean {
        return this.$accessor.isLocked(resource)
      },
      toggleMenu() {
        this.$accessor.client.toggleSide()
        this.readTexts = this.texts
      },
      lockedTooltip(resource: AdminLockResource) {
        if (this.admin) {
          return this.$t(`locks.${resource}.` + (this.isLocked(resource) ? `unlock` : `lock`))
        }

        return this.$t(`locks.${resource}.` + (this.isLocked(resource) ? `locked` : `unlocked`))
      },
    },
  })
</script>
