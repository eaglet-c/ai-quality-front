<script setup>
import { computed } from 'vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

const props = defineProps({
  source: { type: String, default: '' },
  emptyText: { type: String, default: '该章节暂无内容' }
})

// 外链统一新窗口打开；净化后渲染，防 XSS
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

const html = computed(() => {
  const src = (props.source || '').trim()
  if (!src) return `<p class="md-empty">${props.emptyText}</p>`
  return DOMPurify.sanitize(marked.parse(src, { async: false }))
})
</script>

<template>
  <div class="markdown-body" v-html="html"></div>
</template>

<style scoped>
.markdown-body {
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--text);
  word-break: break-word;
}

.markdown-body :deep(.md-empty) {
  margin: 40px 0;
  text-align: center;
  color: var(--muted);
}

.markdown-body :deep(h1),
.markdown-body :deep(h2),
.markdown-body :deep(h3),
.markdown-body :deep(h4),
.markdown-body :deep(h5) {
  margin: 18px 0 10px;
  color: var(--text-strong);
  line-height: 1.4;
}

.markdown-body :deep(h2) {
  font-size: 16px;
  padding-bottom: 6px;
  border-bottom: 1px dashed var(--border);
}

.markdown-body :deep(h3) {
  font-size: 14.5px;
}

.markdown-body :deep(h4) {
  font-size: 13.5px;
}

.markdown-body :deep(p) {
  margin: 8px 0;
}

.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  margin: 8px 0;
  padding-left: 22px;
}

.markdown-body :deep(li) {
  margin: 3px 0;
}

.markdown-body :deep(blockquote) {
  margin: 10px 0;
  padding: 8px 14px;
  border-left: 3px solid var(--primary);
  background: var(--primary-tint);
  border-radius: 0 8px 8px 0;
  color: #475569;
}

.markdown-body :deep(code) {
  padding: 1px 6px;
  border-radius: 5px;
  background: #eef2fb;
  color: #1d4ed8;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
}

.markdown-body :deep(pre) {
  margin: 10px 0;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  background: #0f172a;
  overflow-x: auto;
}

.markdown-body :deep(pre code) {
  padding: 0;
  background: transparent;
  color: #e2e8f0;
  font-size: 12.5px;
}

.markdown-body :deep(table) {
  margin: 10px 0;
  border-collapse: collapse;
  font-size: 12.5px;
  max-width: 100%;
}

.markdown-body :deep(th),
.markdown-body :deep(td) {
  padding: 6px 10px;
  border: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.markdown-body :deep(th) {
  background: var(--primary-tint);
  color: var(--text-strong);
  font-weight: 600;
  white-space: nowrap;
}

.markdown-body :deep(tr:nth-child(even) td) {
  background: #fafcff;
}

.markdown-body :deep(a) {
  color: var(--primary);
}

.markdown-body :deep(hr) {
  margin: 14px 0;
  border: 0;
  border-top: 1px dashed var(--border);
}
</style>
