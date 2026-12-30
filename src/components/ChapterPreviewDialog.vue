<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import MarkdownView from './MarkdownView.vue'

/**
 * 章节内容放大预览弹窗：全屏展示当前章节的 Markdown 渲染结果，支持 70%–200% 缩放。
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  source: { type: String, default: '' }
})

const emit = defineEmits(['close'])

const MIN_ZOOM = 0.7
const MAX_ZOOM = 2
const zoom = ref(1)

function zoomBy(delta) {
  zoom.value = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round((zoom.value + delta) * 100) / 100))
}

function resetZoom() {
  zoom.value = 1
}

function onKeydown(event) {
  if (event.key === 'Escape') emit('close')
}

watch(
  () => props.open,
  (open) => {
    zoom.value = 1
    if (open) window.addEventListener('keydown', onKeydown)
    else window.removeEventListener('keydown', onKeydown)
  }
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

function closeOnMask(event) {
  if (event.target === event.currentTarget) emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="preview-mask" @mousedown.self="closeOnMask">
      <div class="preview-dialog">
        <header class="preview-head">
          <div class="preview-title">
            <h3>{{ title || '章节内容预览' }}</h3>
            <p v-if="subtitle">{{ subtitle }}</p>
          </div>
          <div class="zoom-bar">
            <button
              title="缩小"
              :disabled="zoom <= MIN_ZOOM"
              @click="zoomBy(-0.15)"
            ><AppIcon name="zoom-out" :size="14" /></button>
            <span>{{ Math.round(zoom * 100) }}%</span>
            <button
              title="放大"
              :disabled="zoom >= MAX_ZOOM"
              @click="zoomBy(0.15)"
            ><AppIcon name="zoom-in" :size="14" /></button>
            <button class="reset-btn" title="恢复 100%" @click="resetZoom">1:1</button>
          </div>
          <button class="close-btn" title="关闭（Esc）" @click="emit('close')">
            <AppIcon name="close" :size="16" />
          </button>
        </header>

        <div class="preview-body">
          <div
            class="preview-zoom"
            :style="zoom !== 1 ? { zoom, width: `calc(100% / ${zoom})` } : null"
          >
            <MarkdownView :source="source" empty-text="该章节暂无正文" />
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.preview-mask {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: grid;
  place-items: center;
  background: rgba(15, 23, 42, 0.35);
}

.preview-dialog {
  width: min(960px, calc(100vw - 48px));
  height: min(92vh, 900px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.3);
}

.preview-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
  padding: 13px 18px;
  border-bottom: 1px solid var(--border);
  background: #fbfcff;
}

.preview-title {
  min-width: 0;
  flex: 1;
}

.preview-title h3 {
  margin: 0;
  font-size: 15px;
  color: var(--text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.preview-title p {
  margin: 3px 0 0;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.zoom-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 3px;
  border: 1px solid #d9e3fa;
  border-radius: 9px;
  background: #fff;
}

.zoom-bar button {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--primary-dark);
  cursor: pointer;
}

.zoom-bar button:hover:not(:disabled) {
  background: var(--primary-tint);
}

.zoom-bar button:disabled {
  color: #c3cede;
  cursor: not-allowed;
}

.zoom-bar span {
  min-width: 42px;
  text-align: center;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text);
}

.zoom-bar .reset-btn {
  width: auto;
  padding: 0 8px;
  border-left: 1px dashed var(--border);
  border-radius: 0 7px 7px 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}

.close-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: none;
  border: 0;
  border-radius: 8px;
  background: #f3f7ff;
  color: var(--muted);
  cursor: pointer;
}

.close-btn:hover {
  background: var(--primary-light);
  color: var(--primary-dark);
}

.preview-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 22px 30px 32px;
}

.preview-zoom {
  margin: 0 auto;
  transform-origin: top left;
}
</style>
