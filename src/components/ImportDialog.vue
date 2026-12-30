<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { importRequirement } from '../api/requirements'

const props = defineProps({
  open: { type: Boolean, default: false },
  // true=「重新导入」入口：后端跳过版本命中，始终新导入并重新评分
  reimport: { type: Boolean, default: false }
})
const emit = defineEmits(['close', 'imported'])

const tabs = [
  { key: 'local', label: '本地文档', desc: 'Markdown · 限 10M', icon: 'upload' },
  { key: 'online', label: '在线文档', desc: '暂未接入', icon: 'link' },
  { key: 'knowledge', label: '知识库', desc: '暂未接入', icon: 'book' }
]

const activeTab = ref('local')
const onlineUrl = ref('')
const localFile = ref(null)
const fileError = ref('')
const uploadError = ref('')
const dragOver = ref(false)
const fileInput = ref(null)
const importing = ref(false)
// 迭代版本号：代表本次整个迭代，随需求文档一起落库
const version = ref('')

const knowledgeDocs = ref([
  { id: 1, name: 'AI 质量平台产品需求说明书', type: 'docx', size: '1.8 MB', date: '2026-11-28' },
  { id: 2, name: '用户中心重构需求文档', type: 'pdf', size: '3.2 MB', date: '2026-11-20' },
  { id: 3, name: '接口自动化测试方案', type: 'md', size: '86 KB', date: '2026-11-15' },
  { id: 4, name: '移动端兼容性测试规范', type: 'docx', size: '942 KB', date: '2026-10-30' }
])
const selectedDocs = ref([])

const allowedExt = ['md', 'markdown']
const maxSize = 10 * 1024 * 1024

const localValid = computed(() => !!localFile.value && !fileError.value)
const versionValid = computed(() => !!version.value.trim())
// 在线文档/知识库本期未接入后端，仅本地 Markdown 可导入
const canImport = computed(() => {
  if (importing.value) return false
  return activeTab.value === 'local' && localValid.value && versionValid.value
})

const importName = computed(() => localFile.value?.name || '本地文档')

function switchTab(key) {
  activeTab.value = key
  fileError.value = ''
  uploadError.value = ''
}

function validateFile(file) {
  fileError.value = ''
  if (!file) return
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!allowedExt.includes(ext)) {
    fileError.value = '格式不支持，当前仅可导入 Markdown 文件（.md / .markdown）'
    return
  }
  if (file.size > maxSize) {
    fileError.value = '文件超过 10M，请压缩后重新上传'
    return
  }
  localFile.value = file
}

function onFileChange(event) {
  const file = event.target.files?.[0]
  if (file) validateFile(file)
  event.target.value = ''
}

function onDrop(event) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) validateFile(file)
}

function clearFile() {
  localFile.value = null
  fileError.value = ''
  uploadError.value = ''
}

function toggleDoc(id) {
  const index = selectedDocs.value.indexOf(id)
  if (index >= 0) selectedDocs.value.splice(index, 1)
  else selectedDocs.value.push(id)
}

function toggleAll() {
  if (selectedDocs.value.length === knowledgeDocs.value.length) selectedDocs.value = []
  else selectedDocs.value = knowledgeDocs.value.map((d) => d.id)
}

function close() {
  if (importing.value) return
  emit('close')
}

async function doImport() {
  if (!canImport.value || !localFile.value) return
  importing.value = true
  uploadError.value = ''
  try {
    const requirement = await importRequirement(localFile.value, version.value.trim(), {
      reimport: props.reimport
    })
    importing.value = false
    version.value = ''
    emit('imported', requirement)
  } catch (err) {
    importing.value = false
    uploadError.value = err.message || '导入失败，请稍后重试'
  }
}

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <div v-if="open" class="dialog-mask" @click.self="close">
    <div class="import-dialog">
      <header class="import-head">
        <span class="import-head-icon"><AppIcon name="file" :size="19" /></span>
        <div class="import-head-text">
          <h3>导入需求文档</h3>
          <p>选择需求来源，导入后可自动解析章节结构并生成完整性评分</p>
        </div>
        <button class="dialog-close" title="关闭" @click="close"><AppIcon name="close" :size="18" /></button>
      </header>

      <div class="import-tabs">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="import-tab"
          :class="{ active: activeTab === tab.key }"
          @click="switchTab(tab.key)"
        >
          <AppIcon :name="tab.icon" :size="17" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <div class="import-body">
        <div v-if="activeTab === 'online'" class="pane">
          <label class="field-label">飞书文档链接</label>
          <div class="link-input-wrap">
            <AppIcon name="link" :size="16" />
            <input
              v-model="onlineUrl"
              class="link-input"
              type="url"
              disabled
              placeholder="粘贴飞书在线文档分享链接，如 https://xxx.feishu.cn/docx/..."
            />
          </div>
          <div class="pane-tip">
            <AppIcon name="sparkles" :size="14" />
            <span>该导入方式暂未接入，请使用「本地文档」上传 Markdown 需求文档。</span>
          </div>
        </div>

        <div v-else-if="activeTab === 'local'" class="pane">
          <label class="field-label">迭代版本号</label>
          <input
            v-model="version"
            class="version-input"
            type="text"
            maxlength="64"
            placeholder="本次整个迭代的版本号，如 V1.0.0 / 2026-S1"
          />
          <label class="field-label">上传文件</label>
          <div
            class="drop-zone"
            :class="{ over: dragOver, invalid: !!fileError }"
            @click="fileInput?.click()"
            @dragover.prevent="dragOver = true"
            @dragleave.prevent="dragOver = false"
            @drop.prevent="onDrop"
          >
            <AppIcon name="upload" :size="26" />
            <strong>点击选择文件，或将文件拖拽到此处</strong>
            <small>支持 Markdown（.md / .markdown），单个文件不超过 10M</small>
          </div>
          <input ref="fileInput" class="file-input" type="file" accept=".md,.markdown" @change="onFileChange" />
          <div v-if="fileError" class="file-error"><AppIcon name="close" :size="14" />{{ fileError }}</div>
          <div v-if="uploadError" class="file-error"><AppIcon name="close" :size="14" />{{ uploadError }}</div>
          <div v-if="localFile && !fileError" class="file-picked">
            <span class="file-picked-icon"><AppIcon name="file" :size="17" /></span>
            <div class="file-picked-info">
              <strong>{{ localFile.name }}</strong>
              <small>{{ formatSize(localFile.size) }} · 格式校验通过</small>
            </div>
            <button class="file-remove" title="移除文件" @click="clearFile"><AppIcon name="close" :size="15" /></button>
          </div>
        </div>

        <div v-else class="pane">
          <div class="knowledge-head">
            <label class="field-label">平台知识库</label>
            <button class="select-all" @click="toggleAll">
              {{ selectedDocs.length === knowledgeDocs.length && knowledgeDocs.length ? '取消全选' : '全选' }}
            </button>
          </div>
          <div class="knowledge-list">
            <button
              v-for="doc in knowledgeDocs"
              :key="doc.id"
              class="knowledge-row"
              :class="{ selected: selectedDocs.includes(doc.id) }"
              @click="toggleDoc(doc.id)"
            >
              <span class="row-check"><AppIcon v-if="selectedDocs.includes(doc.id)" name="check" :size="12" /></span>
              <span class="row-icon"><AppIcon name="file" :size="17" /></span>
              <span class="row-info">
                <strong>{{ doc.name }}</strong>
                <small>{{ doc.type.toUpperCase() }} · {{ doc.size }} · 更新于 {{ doc.date }}</small>
              </span>
            </button>
          </div>
          <p class="knowledge-tip">已选 {{ selectedDocs.length }} 份文档，将合并解析为统一的需求章节。</p>
          <div class="pane-tip">
            <AppIcon name="sparkles" :size="14" />
            <span>该导入方式暂未接入，请使用「本地文档」上传 Markdown 需求文档。</span>
          </div>
        </div>
      </div>

      <footer class="import-foot">
        <span class="import-foot-hint">
          <AppIcon name="sparkles" :size="13" />
          {{ tabs.find((t) => t.key === activeTab)?.desc }}
        </span>
        <div class="import-foot-actions">
          <button class="ghost-btn" :disabled="importing" @click="close">取消</button>
          <button class="next-btn" :disabled="!canImport" @click="doImport">
            <AppIcon v-if="importing" name="refresh" :size="15" class="spin" />
            {{ importing ? '正在解析…' : '开始导入' }}
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.45);
}

.import-dialog {
  width: min(600px, 100%);
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: var(--radius-lg);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.24);
  overflow: hidden;
}

.import-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
  padding: 17px 20px;
  border-bottom: 1px solid var(--border);
}

.import-head-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 11px;
  background: var(--primary-tint);
  color: var(--primary);
}

.import-head-text {
  min-width: 0;
}

.import-head-text h3 {
  margin: 0;
  font-size: 15px;
  color: var(--text-strong);
}

.import-head-text p {
  margin: 4px 0 0;
  font-size: 11.5px;
  color: var(--muted);
}

.dialog-close {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  margin-left: auto;
  flex: none;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
}

.dialog-close:hover {
  background: #f1f5f9;
  color: var(--text-strong);
}

.import-tabs {
  display: flex;
  gap: 6px;
  flex: none;
  padding: 12px 20px 0;
}

.import-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 16px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
  color: #475569;
  font-size: 12.5px;
  transition: all 0.15s;
}

.import-tab:hover {
  border-color: #bfd3fb;
  color: var(--primary-dark);
}

.import-tab.active {
  border-color: var(--primary);
  background: var(--primary-tint);
  color: var(--primary-dark);
  font-weight: 700;
}

.import-body {
  flex: 1;
  min-height: 260px;
  overflow-y: auto;
  padding: 18px 20px;
}

.pane {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.field-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-strong);
}

.version-input {
  height: 42px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 12.5px;
  color: var(--text-strong);
  transition: border-color 0.15s;
}

.version-input:focus {
  outline: none;
  border-color: var(--primary);
}

.version-input::placeholder {
  color: #a9b6cc;
}

.link-input-wrap {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0 12px;
  height: 42px;
  border: 1px solid var(--border);
  border-radius: 10px;
  color: var(--primary);
  transition: border-color 0.15s;
}

.link-input-wrap:focus-within {
  border-color: var(--primary);
}

.link-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  font-size: 12.5px;
  color: var(--text-strong);
}

.link-input::placeholder {
  color: #a9b6cc;
}

.sample-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: 11.5px;
}

.sample-link:hover {
  text-decoration: underline;
}

.pane-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 6px;
  padding: 11px 13px;
  border-radius: 10px;
  background: var(--primary-tint);
  color: #475569;
  font-size: 11.5px;
  line-height: 1.6;
}

.pane-tip .app-icon {
  flex: none;
  margin-top: 1px;
  color: var(--primary);
}

.drop-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 154px;
  padding: 20px;
  border: 1.5px dashed #bfd3fb;
  border-radius: 12px;
  background: #f8faff;
  color: var(--primary);
  text-align: center;
  cursor: pointer;
  transition: all 0.15s;
}

.drop-zone:hover,
.drop-zone.over {
  border-color: var(--primary);
  background: var(--primary-tint);
}

.drop-zone.invalid {
  border-color: #f3b4b4;
  background: #fff7f7;
  color: #ef6b6b;
}

.drop-zone strong {
  font-size: 12.5px;
  color: var(--text-strong);
}

.drop-zone small {
  max-width: 360px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

.file-input {
  display: none;
}

.file-error {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: #e05252;
}

.file-picked {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid #cdeecf;
  border-radius: 10px;
  background: #f5fcf6;
}

.file-picked-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 9px;
  background: #fff;
  color: #2ea24a;
}

.file-picked-info {
  min-width: 0;
  flex: 1;
}

.file-picked-info strong {
  display: block;
  font-size: 12.5px;
  color: var(--text-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-picked-info small {
  font-size: 11px;
  color: #2ea24a;
}

.file-remove {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  flex: none;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
}

.file-remove:hover {
  background: #e8f6ea;
  color: #e05252;
}

.knowledge-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.select-all {
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: 11.5px;
}

.select-all:hover {
  text-decoration: underline;
}

.knowledge-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.knowledge-row {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
  text-align: left;
  transition: all 0.15s;
}

.knowledge-row:hover {
  border-color: #bfd3fb;
  background: #fafcff;
}

.knowledge-row.selected {
  border-color: var(--primary);
  background: var(--primary-tint);
}

.row-check {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex: none;
  border: 1.5px solid #bfcdea;
  border-radius: 5px;
  color: #fff;
}

.knowledge-row.selected .row-check {
  border-color: var(--primary);
  background: var(--primary);
}

.row-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 8px;
  background: #eef4ff;
  color: var(--primary);
}

.row-info {
  min-width: 0;
}

.row-info strong {
  display: block;
  font-size: 12.5px;
  color: var(--text-strong);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-info small {
  font-size: 11px;
  color: var(--muted);
}

.knowledge-tip {
  margin: 4px 0 0;
  font-size: 11.5px;
  color: var(--muted);
}

.import-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  padding: 14px 20px;
  border-top: 1px solid var(--border);
  background: #fcfdff;
}

.import-foot-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--muted);
}

.import-foot-hint .app-icon {
  color: var(--primary);
}

.import-foot-actions {
  display: flex;
  gap: 9px;
}

.ghost-btn,
.next-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 34px;
  padding: 0 17px;
  border-radius: 9px;
  font-size: 12.5px;
}

.ghost-btn {
  border: 1px solid #d5e1fa;
  background: #fff;
  color: var(--primary-dark);
}

.ghost-btn:hover:not(:disabled) {
  background: var(--primary-tint);
}

.next-btn {
  border: 1px solid var(--primary);
  background: var(--primary);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 6px 14px rgba(37, 99, 235, 0.25);
}

.next-btn:hover:not(:disabled) {
  background: var(--primary-dark);
}

.next-btn:disabled,
.ghost-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  box-shadow: none;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 560px) {
  .import-tabs { flex-wrap: wrap; }
  .import-foot-hint { display: none; }
}
</style>
