<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import ModuleTreeNode from './ModuleTreeNode.vue'
import {
  createTestModule,
  deleteTestModule,
  listTestModules,
  updateTestModule
} from '../api/testmodules'
import {
  createTestPoint,
  deleteTestPoint,
  deleteTestPoints,
  listTestPoints,
  updateTestPoint
} from '../api/testpoints'
import { generateTestPoints, getRequirement, getRequirements, getTestPointGenerationStatus } from '../api/requirements'

/**
 * AI 测试点管理（工作进度第 2 步）：
 * - 业务模块树来自 AI 生成（评审通过后自动触发），平铺 rows 按 parent_id + sort 组树
 * - 点击模块展示其测试点；模块树支持新建根/子模块、重命名、级联删除
 * - AI 生成中轮询状态，完成后自动刷新；失败可重试；支持手动重新生成（确认防误覆盖）
 */
defineOptions({ name: 'TestPointManage' })

const props = defineProps({
  requirement: { type: Object, required: true },
  step: { type: Object, default: null }
})

/* ---------- 基础状态（TDZ 安全：全部 ref 先于 watch 声明） ---------- */
const loading = ref(true)
const loadError = ref('')
const pointsError = ref('')
const successTip = ref('')
let successTimer = null
let loadSeq = 0

const req = ref(null) // 需求详情
const modules = ref([]) // 业务模块平铺列表
const points = ref([]) // 当前需求全部测试点
const selectedModuleId = ref(null)
const expandedIds = reactive(new Set())
const checkedIds = ref([])

/* ---------- AI 生成状态 ---------- */
const genStatus = ref('none') // none | pending | generating | done | failed
const genError = ref('')
let genTimer = null

const genRunning = computed(() => genStatus.value === 'pending' || genStatus.value === 'generating')

/* ---------- 模块树组树 ---------- */
function buildTree(rows) {
  const map = {}
  rows.forEach((r) => (map[r.id] = { ...r, children: [] }))
  const roots = []
  rows.forEach((r) => {
    const n = map[r.id]
    if (r.parent_id != null && map[r.parent_id]) map[r.parent_id].children.push(n)
    else roots.push(n)
  })
  const sortRec = (list) => {
    list.sort((a, b) => (a.sort || 0) - (b.sort || 0))
    list.forEach((n) => sortRec(n.children))
  }
  sortRec(roots)
  return roots
}

const tree = computed(() => buildTree(modules.value))

/* ---------- 子树聚合计数（含子孙测试点） ---------- */
const subtreeCount = computed(() => {
  const direct = {}
  points.value.forEach((p) => {
    if (p.module_id != null) direct[p.module_id] = (direct[p.module_id] || 0) + 1
  })
  const childMap = {}
  modules.value.forEach((m) => {
    if (m.parent_id != null) (childMap[m.parent_id] ||= []).push(m.id)
  })
  const total = {}
  const walk = (id) => {
    let n = direct[id] || 0
    ;(childMap[id] || []).forEach((ci) => (n += walk(ci)))
    total[id] = n
    return n
  }
  modules.value.forEach((m) => walk(m.id))
  return total
})

/* ---------- 数据加载 ---------- */
function setSuccessTip(msg) {
  successTip.value = msg
  clearTimeout(successTimer)
  successTimer = setTimeout(() => (successTip.value = ''), 2600)
}

async function loadModules(seq) {
  const rows = await listTestModules(req.value.id)
  if (seq !== loadSeq) return
  modules.value = rows
}

async function loadPoints(seq) {
  const rows = await listTestPoints(req.value.id)
  if (seq !== loadSeq) return
  points.value = rows
  checkedIds.value = []
}

async function loadGenStatus(seq) {
  const st = await getTestPointGenerationStatus(req.value.id)
  if (seq !== loadSeq) return
  genStatus.value = st.status || 'none'
  genError.value = st.error || ''
}

function scheduleGenPoll() {
  clearTimeout(genTimer)
  if (!genRunning.value || !req.value) return
  genTimer = setTimeout(async () => {
    const seq = loadSeq
    try {
      const st = await getTestPointGenerationStatus(req.value.id)
      if (seq !== loadSeq) return
      genStatus.value = st.status || 'done'
      genError.value = st.error || ''
      if (genStatus.value === 'done') {
        await Promise.all([loadModules(seq), loadPoints(seq)])
        // 生成完成后选中首个模块，便于直接浏览
        if (selectedModuleId.value == null && modules.value.length) {
          selectedModuleId.value = modules.value[0].id
        }
        setSuccessTip(
          `AI 生成完成：${st.module_count ?? modules.value.length} 个模块、${
            st.point_count ?? points.value.length
          } 个测试点`
        )
      } else if (genStatus.value === 'pending' || genStatus.value === 'generating') {
        scheduleGenPoll()
      }
    } catch (e) {
      /* 轮询失败静默停止，用户可手动刷新 */
    }
  }, 3000)
}

function stopGenPoll() {
  clearTimeout(genTimer)
  genTimer = null
}

/** 加载需求详情 + 模块 + 测试点 + 生成状态；默认自增 seq（调用方也可预置后传入） */
async function applyRequirement(id, seq = ++loadSeq) {
  loading.value = true
  loadError.value = ''
  pointsError.value = ''
  successTip.value = ''
  genStatus.value = 'none'
  genError.value = ''
  selectedModuleId.value = null
  checkedIds.value = []
  expandedIds.clear()
  stopGenPoll()
  try {
    const r = await getRequirement(id)
    if (seq !== loadSeq) return
    req.value = r
    await loadModules(seq)
    await loadPoints(seq)
    await loadGenStatus(seq)
    if (genRunning.value) scheduleGenPoll()
    // 默认选中第一个模块，便于直接查看
    if (selectedModuleId.value == null && modules.value.length) {
      selectedModuleId.value = modules.value[0].id
    }
  } catch (e) {
    if (seq !== loadSeq) return
    loadError.value = e.message || '加载失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

/* 需求切换时重新加载（immediate 首载）。
   props.requirement 可能为空（未经过步骤 1 导入，直接进入/页面刷新）：
   回退取需求列表最新一条（后端按 id 倒序）。 */
watch(
  () => props.requirement?.id,
  (id) => {
    const seq = ++loadSeq
    if (id) {
      applyRequirement(id, seq)
      return
    }
    getRequirements()
      .then((list) => {
        if (seq !== loadSeq) return
        if (list?.length) applyRequirement(list[0].id, ++loadSeq)
        else loading.value = false
      })
      .catch(() => {
        if (seq === loadSeq) loading.value = false
      })
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  stopGenPoll()
  clearTimeout(successTimer)
})

/* ---------- 模块树交互 ---------- */
function toggleExpand(node) {
  if (expandedIds.has(node.id)) expandedIds.delete(node.id)
  else expandedIds.add(node.id)
}

function selectModule(node) {
  selectedModuleId.value = node.id
}

function collectSubtreeIds(node) {
  const ids = [node.id]
  const stack = [...(node.children || [])]
  while (stack.length) {
    const cur = stack.pop()
    ids.push(cur.id)
    stack.push(...(cur.children || []))
  }
  return ids
}

const currentModuleName = computed(() => {
  const m = modules.value.find((x) => x.id === selectedModuleId.value)
  return m ? m.name : ''
})

const currentModulePoints = computed(() =>
  selectedModuleId.value == null ? [] : points.value.filter((p) => p.module_id === selectedModuleId.value)
)

/* 所属模块下拉：树平铺 + 缩进层级 */
const moduleOptions = computed(() => {
  const opts = []
  const walk = (nodes, depth) => {
    nodes.forEach((n) => {
      opts.push({ id: n.id, name: n.name, depth })
      walk(n.children || [], depth + 1)
    })
  }
  walk(tree.value, 0)
  return opts
})

/** 生成进行中禁止人工改动，轻提示 */
function busyGuard() {
  if (genRunning.value) {
    setSuccessTip('AI 生成进行中，请稍候再操作')
    return true
  }
  return false
}

/* ---------- 模块新增/重命名 ---------- */
const moduleDialogOpen = ref(false)
const moduleDialogMode = ref('create') // create | rename
const moduleDialogParent = ref(null) // 新建子模块时的父模块
const moduleDialogTarget = ref(null)
const moduleFormName = ref('')
const moduleFormError = ref('')
const moduleSaving = ref(false)

function openCreateModule(node = null) {
  if (busyGuard()) return
  moduleDialogMode.value = 'create'
  moduleDialogParent.value = node
  moduleDialogTarget.value = null
  moduleFormName.value = ''
  moduleFormError.value = ''
  moduleDialogOpen.value = true
}

function openRenameModule(node) {
  if (busyGuard()) return
  moduleDialogMode.value = 'rename'
  moduleDialogParent.value = null
  moduleDialogTarget.value = node
  moduleFormName.value = node.name
  moduleFormError.value = ''
  moduleDialogOpen.value = true
}

async function saveModule() {
  const name = moduleFormName.value.trim()
  if (!name) {
    moduleFormError.value = '模块名称不能为空'
    return
  }
  moduleSaving.value = true
  moduleFormError.value = ''
  try {
    if (moduleDialogMode.value === 'rename') {
      await updateTestModule(moduleDialogTarget.value.id, { name })
      setSuccessTip('模块已重命名')
    } else {
      const payload = { requirement_id: req.value.id, name }
      if (moduleDialogParent.value) {
        payload.parent_id = moduleDialogParent.value.id
        expandedIds.add(moduleDialogParent.value.id) // 展开父级，让新模块可见
      }
      await createTestModule(payload)
      setSuccessTip('模块已创建')
    }
    await loadModules(loadSeq)
    moduleDialogOpen.value = false
  } catch (e) {
    moduleFormError.value = e.message || '保存失败'
  } finally {
    moduleSaving.value = false
  }
}

/* ---------- 模块级联删除 ---------- */
function askDeleteModule(node) {
  if (busyGuard()) return
  confirmMode.value = 'module'
  confirmPayload.value = {
    module: node,
    pointCount: subtreeCount.value[node.id] || 0
  }
  confirmOpen.value = true
}

async function doDeleteModule() {
  const node = confirmPayload.value.module
  try {
    const res = await deleteTestModule(node.id)
    const removed = collectSubtreeIds(node)
    await Promise.all([loadModules(loadSeq), loadPoints(loadSeq)])
    if (removed.includes(selectedModuleId.value)) {
      selectedModuleId.value = modules.value.length ? modules.value[0].id : null
    }
    setSuccessTip(`已删除业务模块：${res.deleted_modules} 个模块、${res.deleted_points} 个测试点`)
  } catch (e) {
    setSuccessTip(e.message || '删除失败')
  }
}

/* ---------- 测试点新增/修改 ---------- */
const pointDialogOpen = ref(false)
const pointDialogMode = ref('create') // create | edit
const pointEditingId = ref(null)
const pointForm = reactive({ moduleId: null, name: '', priority: '中', description: '' })
const pointFormError = ref('')
const pointSaving = ref(false)

function addPoint() {
  if (busyGuard()) return
  if (!selectedModuleId.value) {
    setSuccessTip('请先点击左侧业务模块，再添加测试点')
    return
  }
  pointDialogMode.value = 'create'
  pointEditingId.value = null
  pointForm.moduleId = selectedModuleId.value
  pointForm.name = ''
  pointForm.priority = '中'
  pointForm.description = ''
  pointFormError.value = ''
  pointDialogOpen.value = true
}

function editPoint(p) {
  if (busyGuard()) return
  pointDialogMode.value = 'edit'
  pointEditingId.value = p.id
  pointForm.moduleId = p.module_id
  pointForm.name = p.name
  pointForm.priority = p.priority
  pointForm.description = p.description || ''
  pointFormError.value = ''
  pointDialogOpen.value = true
}

async function savePoint() {
  const name = pointForm.name.trim()
  if (!name) {
    pointFormError.value = '测试点名称不能为空'
    return
  }
  if (!pointForm.moduleId) {
    pointFormError.value = '请选择所属模块'
    return
  }
  pointSaving.value = true
  pointFormError.value = ''
  try {
    const payload = {
      module_id: pointForm.moduleId,
      name,
      priority: pointForm.priority,
      description: pointForm.description.trim()
    }
    if (pointDialogMode.value === 'edit') {
      await updateTestPoint(pointEditingId.value, payload)
      setSuccessTip('测试点已修改')
    } else {
      await createTestPoint({ requirement_id: req.value.id, ...payload })
      setSuccessTip('测试点已添加')
    }
    await loadPoints(loadSeq)
    pointDialogOpen.value = false
  } catch (e) {
    pointFormError.value = e.message || '保存失败'
  } finally {
    pointSaving.value = false
  }
}

/* ---------- 测试点复选 / 删除 ---------- */
const allChecked = computed(() => {
  const list = currentModulePoints.value
  return list.length > 0 && list.every((p) => checkedIds.value.includes(p.id))
})

const partChecked = computed(() => {
  const list = currentModulePoints.value
  const n = list.filter((p) => checkedIds.value.includes(p.id)).length
  return n > 0 && n < list.length
})

function toggleOne(p) {
  const i = checkedIds.value.indexOf(p.id)
  if (i >= 0) checkedIds.value.splice(i, 1)
  else checkedIds.value.push(p.id)
}

function toggleAll() {
  const list = currentModulePoints.value
  if (allChecked.value) checkedIds.value = []
  else checkedIds.value = list.map((p) => p.id)
}

function askDeletePoint(p) {
  if (busyGuard()) return
  confirmMode.value = 'single'
  confirmPayload.value = { point: p }
  confirmOpen.value = true
}

async function doDeletePoint() {
  const p = confirmPayload.value.point
  try {
    await deleteTestPoint(p.id)
    await loadPoints(loadSeq)
    setSuccessTip('测试点已删除')
  } catch (e) {
    setSuccessTip(e.message || '删除失败')
  }
}

function askBatchDelete() {
  if (busyGuard()) return
  if (checkedIds.value.length === 0) return
  confirmMode.value = 'batch'
  confirmPayload.value = { pointCount: checkedIds.value.length }
  confirmOpen.value = true
}

async function doBatchDelete() {
  const ids = checkedIds.value.slice()
  try {
    const res = await deleteTestPoints(req.value.id, ids)
    await loadPoints(loadSeq)
    setSuccessTip(`已删除 ${res.deleted} 个测试点`)
  } catch (e) {
    setSuccessTip(e.message || '删除失败')
  }
}

/* ---------- AI 生成（首次 / 重新生成 / 失败重试） ---------- */
function startGenerate() {
  if (!req.value) return
  const doStart = async () => {
    try {
      const st = await generateTestPoints(req.value.id)
      genStatus.value = st.status || 'pending'
      genError.value = st.error || ''
      scheduleGenPoll()
    } catch (e) {
      if (e?.status === 409) {
        // 已有任务进行中：进入轮询跟随
        genStatus.value = 'generating'
        genError.value = ''
        scheduleGenPoll()
      } else {
        genStatus.value = 'failed'
        genError.value = e.message || '生成触发失败，请稍后重试'
      }
    }
  }
  doStart()
}

/* 重新生成前确认：会覆盖人工修正内容 */
function askRegenerate() {
  if (busyGuard()) return
  confirmMode.value = 'regenerate'
  confirmPayload.value = {
    moduleCount: modules.value.length,
    pointCount: points.value.length
  }
  confirmOpen.value = true
}

/* ---------- 确认弹窗 ---------- */
const confirmOpen = ref(false)
const confirmMode = ref('') // single | batch | module | regenerate
const confirmPayload = ref({})

function confirmAction() {
  const mode = confirmMode.value
  confirmOpen.value = false
  if (mode === 'single') doDeletePoint()
  else if (mode === 'batch') doBatchDelete()
  else if (mode === 'module') doDeleteModule()
  else if (mode === 'regenerate') startGenerate()
}
</script>

<template>
  <div class="tp-body">
    <!-- 左侧：业务模块树 -->
    <div class="module-panel">
      <div class="module-head">
        <div class="module-title">
          <AppIcon name="folder" :size="14" />
          <span>业务模块</span>
          <span v-if="modules.length" class="module-title-count">{{ modules.length }}</span>
        </div>
        <button
          class="module-add"
          title="新建根模块"
          aria-label="新建根模块"
          :disabled="genRunning"
          @click="openCreateModule(null)"
        >
          <AppIcon name="plus" :size="13" />
        </button>
      </div>
      <div class="module-scroll">
        <div v-if="loading" class="panel-center"><span class="aq-spin"></span></div>
        <div v-else-if="loadError" class="panel-center panel-error">{{ loadError }}</div>
        <div v-else-if="modules.length === 0" class="module-empty">
          <AppIcon name="box" :size="22" />
          <span>暂无业务模块<br />点击右上角「+」新建根模块</span>
        </div>
        <div v-else class="tree-wrap">
          <ModuleTreeNode
            v-for="n in tree"
            :key="n.id"
            :node="n"
            :depth="0"
            :expanded="expandedIds.has(n.id)"
            :expanded-ids="expandedIds"
            :counts="subtreeCount"
            :selected-id="selectedModuleId"
            @toggle="toggleExpand"
            @select="selectModule"
            @rename="openRenameModule"
            @create-child="openCreateModule"
            @remove="askDeleteModule"
          />
        </div>
      </div>
    </div>

    <!-- 右侧：测试点列表 -->
    <div class="tp-main">
      <!-- AI 生成中 -->
      <div v-if="genRunning" class="gen-banner">
        <span class="aq-spin"></span>
        <span>AI 正在生成业务模块与测试点…生成完成后自动刷新</span>
      </div>

      <!-- 生成失败 -->
      <div v-else-if="genStatus === 'failed'" class="gen-banner gen-banner-failed">
        <AppIcon name="close" :size="14" />
        <span class="gen-fail-text">AI 生成失败：{{ genError || '未知错误' }}</span>
        <button class="gen-retry" @click="startGenerate">重试</button>
      </div>

      <!-- 空态：尚未生成（加载中不闪现） -->
      <div v-else-if="!loading && modules.length === 0" class="gen-empty">
        <AppIcon name="sparkles" :size="30" />
        <div class="gen-empty-title">尚未生成业务模块与测试点</div>
        <div class="gen-empty-desc">
          AI 需求分析与评审通过后将自动生成；也可点击下方按钮立即生成
        </div>
        <div class="gen-empty-actions">
          <button class="next-btn" @click="startGenerate">
            <AppIcon name="sparkles" :size="14" /> AI 生成测试点
          </button>
          <button class="ghost-btn" @click="openCreateModule(null)">
            <AppIcon name="plus" :size="13" /> 新建根模块
          </button>
        </div>
      </div>

      <!-- 正常列表 -->
      <template v-else>
        <div class="tp-head">
          <div class="tp-title">
            {{ currentModuleName || '测试点' }}
            <span class="tp-title-count">{{ currentModulePoints.length }}</span>
          </div>
          <span v-if="successTip" class="success-tip">{{ successTip }}</span>
          <div class="tp-actions">
            <button class="ghost-btn danger" title="重新生成将覆盖当前全部模块与测试点" @click="askRegenerate">
              重新生成
            </button>
            <button
              class="ghost-btn danger"
              :disabled="checkedIds.length === 0"
              title="复选批量删除"
              @click="askBatchDelete"
            >
              批量删除
            </button>
            <button
              class="next-btn"
              :disabled="!selectedModuleId"
              :title="selectedModuleId ? '添加测试点' : '请先点击左侧业务模块'"
              @click="addPoint"
            >
              添加测试点
            </button>
          </div>
        </div>

        <div v-if="pointsError" class="points-error">{{ pointsError }}</div>
        <div v-else-if="!selectedModuleId" class="tp-empty-module">请点击左侧业务模块，查看其测试点</div>
        <div v-else-if="currentModulePoints.length === 0" class="tp-empty-module">
          该模块下暂无测试点，点击右上角「添加测试点」补充
        </div>
        <div v-else class="tp-list">
          <div class="tp-row tp-row-head">
            <span class="row-check">
              <input
                type="checkbox"
                :checked="allChecked"
                :indeterminate="partChecked"
                aria-label="全选"
                @change="toggleAll"
              />
            </span>
            <span class="col-name">测试点</span>
            <span class="col-priority">优先级</span>
            <span class="col-desc">描述</span>
            <span class="col-ops">操作</span>
          </div>
          <div v-for="p in currentModulePoints" :key="p.id" class="tp-row">
            <span class="row-check">
              <input type="checkbox" :checked="checkedIds.includes(p.id)" @change="toggleOne(p)" />
            </span>
            <span class="col-name" :title="p.name">{{ p.name }}</span>
            <span class="col-priority">
              <span class="priority-pill" :class="`priority-${p.priority}`">{{ p.priority }}</span>
            </span>
            <span class="col-desc" :title="p.description">{{ p.description || '—' }}</span>
            <span class="col-ops">
              <button class="op-btn" title="修改" aria-label="修改" @click="editPoint(p)">
                <AppIcon name="edit" :size="13" />
              </button>
              <button class="op-btn danger" title="删除" aria-label="删除" @click="askDeletePoint(p)">
                <AppIcon name="trash" :size="13" />
              </button>
            </span>
          </div>
        </div>
      </template>
    </div>

    <!-- 测试点新增/编辑弹窗 -->
    <div v-if="pointDialogOpen" class="dialog-mask" @click.self="pointDialogOpen = false">
      <div class="tp-dialog">
        <div class="dialog-title">{{ pointDialogMode === 'edit' ? '修改测试点' : '添加测试点' }}</div>
        <div class="dialog-field">
          <label class="dialog-label">所属模块</label>
          <select v-model="pointForm.moduleId" class="field-input field-select">
            <option v-for="opt in moduleOptions" :key="opt.id" :value="opt.id">
              {{ '　'.repeat(opt.depth) }}{{ opt.name }}
            </option>
          </select>
        </div>
        <div class="dialog-field">
          <label class="dialog-label">测试点名称</label>
          <input
            v-model="pointForm.name"
            class="field-input"
            placeholder="请输入测试点名称"
            maxlength="200"
          />
        </div>
        <div class="dialog-field">
          <label class="dialog-label">优先级</label>
          <div class="choice-chips">
            <button
              v-for="pr in ['高', '中', '低']"
              :key="pr"
              class="choice-chip"
              :class="[{ on: pointForm.priority === pr }, `priority-${pr}`]"
              @click="pointForm.priority = pr"
            >
              {{ pr }}
            </button>
          </div>
        </div>
        <div class="dialog-field">
          <label class="dialog-label">描述</label>
          <textarea
            v-model="pointForm.description"
            class="field-input field-textarea"
            placeholder="测试点描述（可选）"
            rows="3"
            maxlength="1000"
          ></textarea>
        </div>
        <div v-if="pointFormError" class="dialog-error">{{ pointFormError }}</div>
        <div class="dialog-actions">
          <button class="ghost-btn" @click="pointDialogOpen = false">取消</button>
          <button class="next-btn" :disabled="pointSaving" @click="savePoint">
            {{ pointSaving ? '保存中…' : '保存' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 模块新增/重命名弹窗 -->
    <div v-if="moduleDialogOpen" class="dialog-mask" @click.self="moduleDialogOpen = false">
      <div class="tp-dialog">
        <div class="dialog-title">
          {{
            moduleDialogMode === 'rename'
              ? '重命名模块'
              : moduleDialogParent
                ? `新建子模块（父级：${moduleDialogParent.name}）`
                : '新建根模块'
          }}
        </div>
        <div class="dialog-field">
          <label class="dialog-label">模块名称</label>
          <input
            v-model="moduleFormName"
            class="field-input"
            placeholder="请输入模块名称"
            maxlength="200"
          />
        </div>
        <div v-if="moduleFormError" class="dialog-error">{{ moduleFormError }}</div>
        <div class="dialog-actions">
          <button class="ghost-btn" @click="moduleDialogOpen = false">取消</button>
          <button class="next-btn" :disabled="moduleSaving" @click="saveModule">
            {{ moduleSaving ? '保存中…' : '保存' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 操作确认弹窗 -->
    <div v-if="confirmOpen" class="confirm-mask" @click.self="confirmOpen = false">
      <div class="confirm-dialog">
        <div class="confirm-title">
          {{
            confirmMode === 'single'
              ? '删除测试点'
              : confirmMode === 'batch'
                ? '批量删除测试点'
                : confirmMode === 'module'
                  ? '删除业务模块'
                  : '重新生成测试点'
          }}
        </div>
        <div class="confirm-text">
          {{
            confirmMode === 'single'
              ? `将删除测试点「${confirmPayload.point.name}」，是否继续？`
              : confirmMode === 'batch'
                ? `将删除选中的 ${confirmPayload.pointCount} 个测试点，是否继续？`
                : confirmMode === 'module'
                  ? `将删除业务模块「${confirmPayload.module.name}」及其全部子模块，同时删除其下共 ${confirmPayload.pointCount} 个测试点，是否继续？`
                  : `重新生成将删除当前需求下全部业务模块与测试点（${confirmPayload.moduleCount} 个模块、${confirmPayload.pointCount} 个测试点），由 AI 重新生成，人工修正内容将被覆盖，是否继续？`
          }}
        </div>
        <div class="confirm-actions">
          <button class="ghost-btn" @click="confirmOpen = false">取消</button>
          <button class="next-btn danger" @click="confirmAction">确认{{ confirmMode === 'regenerate' ? '重新生成' : '删除' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tp-body {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 14px;
  height: 100%;
  min-height: 420px;
}

/* ---------- 左侧：模块树 ---------- */
.module-panel {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fff;
  overflow: hidden;
}

.module-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 40px;
  padding: 0 10px 0 12px;
  border-bottom: 1px solid var(--border);
  flex: none;
}

.module-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}

.module-title > .app-icon {
  color: #f0a832;
}

.module-title-count {
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary-dark);
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
}

.module-add {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: var(--primary-light);
  color: var(--primary);
  cursor: pointer;
}

.module-add:hover:not(:disabled) {
  background: var(--primary);
  color: #fff;
}

.module-add:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.module-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 6px;
}

.panel-center {
  display: grid;
  place-items: center;
  height: 120px;
}

.panel-error {
  color: #dc2626;
  font-size: 12px;
  text-align: center;
  padding: 0 16px;
}

.module-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 30px 16px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
  line-height: 1.7;
}

.tree-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* ---------- 右侧主区 ---------- */
.tp-main {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

/* AI 生成中 / 失败提示条 */
.gen-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  border-radius: 10px;
  background: var(--primary-tint);
  color: var(--primary-dark);
  font-size: 12.5px;
  border: 1px solid var(--primary-light);
}

.gen-banner-failed {
  background: #fef2f2;
  border-color: #fecaca;
  color: #b91c1c;
}

.gen-fail-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gen-retry {
  flex: none;
  padding: 4px 12px;
  border: 1px solid #f1a4a4;
  border-radius: 7px;
  background: #fff;
  color: #b91c1c;
  font-size: 12px;
  cursor: pointer;
}

.gen-retry:hover {
  background: #fee2e2;
}

/* 空态卡片 */
.gen-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 56px 24px;
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: #fbfdff;
  color: var(--muted);
  text-align: center;
}

.gen-empty > .app-icon {
  color: var(--primary);
}

.gen-empty-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}

.gen-empty-desc {
  font-size: 12px;
  line-height: 1.7;
}

.gen-empty-actions {
  display: inline-flex;
  gap: 10px;
  margin-top: 10px;
}

.gen-empty-actions .next-btn,
.gen-empty-actions .ghost-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

/* 列表头 */
.tp-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fff;
}

.tp-title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tp-title-count {
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  display: grid;
  place-items: center;
  font-variant-numeric: tabular-nums;
}

.success-tip {
  margin-left: auto;
  padding: 3px 12px;
  border-radius: 999px;
  background: #dcfce7;
  color: #15803d;
  font-size: 12px;
  white-space: nowrap;
  animation: tip-in 0.2s ease;
}

@keyframes tip-in {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.tp-actions {
  display: inline-flex;
  gap: 8px;
  margin-left: auto;
}

.tp-actions .success-tip + & {
  margin-left: 0;
}

/* 按钮 */
.ghost-btn {
  height: 30px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  color: var(--text);
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s, color 0.12s;
}

.ghost-btn:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}

.ghost-btn.danger {
  color: #b91c1c;
}

.ghost-btn.danger:hover:not(:disabled) {
  border-color: #d35656;
  background: #fef2f2;
  color: #b91c1c;
}

.ghost-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.next-btn {
  height: 30px;
  padding: 0 16px;
  border: 0;
  border-radius: 8px;
  background: var(--primary);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.12s;
}

.next-btn:hover:not(:disabled) {
  background: var(--primary-dark);
}

.next-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.next-btn.danger {
  background: #dc2626;
}

.next-btn.danger:hover:not(:disabled) {
  background: #b91c1c;
}

/* 错误 */
.points-error {
  padding: 12px 16px;
  border-radius: 10px;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 12.5px;
  border: 1px solid #fecaca;
}

.tp-empty-module {
  display: grid;
  place-items: center;
  min-height: 220px;
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: #fbfdff;
  color: var(--muted);
  font-size: 13px;
}

/* 测试点列表 */
.tp-list {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #fff;
  overflow: hidden;
}

.tp-row {
  display: grid;
  grid-template-columns: 36px minmax(160px, 1.4fr) 84px minmax(200px, 2fr) 84px;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  min-height: 42px;
  border-bottom: 1px solid var(--border-soft, #f1f4f8);
  font-size: 12.5px;
  color: var(--text);
}

.tp-row:last-child {
  border-bottom: 0;
}

.tp-row:not(.tp-row-head):hover {
  background: var(--primary-tint);
}

.tp-row-head {
  min-height: 36px;
  background: #f7f9fc;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  position: sticky;
  top: 0;
  z-index: 1;
}

.row-check input[type='checkbox'] {
  width: 14px;
  height: 14px;
  accent-color: var(--primary);
  cursor: pointer;
}

.col-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.col-priority {
  display: flex;
}

.priority-pill {
  display: inline-block;
  min-width: 34px;
  padding: 2px 9px;
  border-radius: 999px;
  text-align: center;
  font-size: 11.5px;
  font-weight: 700;
}

.priority-高 {
  background: #fee2e2;
  color: #dc2626;
}

.priority-中 {
  background: #fef3c7;
  color: #d97706;
}

.priority-低 {
  background: #dbeafe;
  color: #2563eb;
}

.col-desc {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--muted);
}

.col-ops {
  display: inline-flex;
  justify-content: flex-end;
  gap: 4px;
}

.op-btn {
  display: grid;
  place-items: center;
  width: 25px;
  height: 25px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.op-btn:hover {
  background: var(--primary-light);
  color: var(--primary);
}

.op-btn.danger:hover {
  background: #fee2e2;
  color: #dc2626;
}

/* ---------- 弹窗 ---------- */
.dialog-mask,
.confirm-mask {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  background: rgba(15, 23, 42, 0.42);
}

.tp-dialog {
  width: 440px;
  max-width: calc(100vw - 40px);
  max-height: 84vh;
  overflow-y: auto;
  padding: 20px 22px;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 18px 50px rgba(15, 23, 42, 0.25);
}

.dialog-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  margin-bottom: 16px;
}

.dialog-field {
  margin-bottom: 14px;
}

.dialog-label {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}

.field-input {
  width: 100%;
  box-sizing: border-box;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 13px;
  color: var(--text);
  background: #fff;
  outline: none;
  transition: border-color 0.12s;
}

.field-input:focus {
  border-color: var(--primary);
}

.field-select {
  cursor: pointer;
}

.field-textarea {
  height: auto;
  min-height: 68px;
  padding: 8px 10px;
  resize: vertical;
  line-height: 1.6;
  font-family: inherit;
}

.choice-chips {
  display: inline-flex;
  gap: 8px;
}

.choice-chip {
  min-width: 50px;
  padding: 5px 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.12s;
}

.choice-chip:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.choice-chip.on.priority-高 {
  border-color: #dc2626;
  background: #fee2e2;
  color: #dc2626;
}

.choice-chip.on.priority-中 {
  border-color: #d97706;
  background: #fef3c7;
  color: #d97706;
}

.choice-chip.on.priority-低 {
  border-color: #2563eb;
  background: #dbeafe;
  color: #2563eb;
}

.dialog-error {
  margin-bottom: 12px;
  padding: 7px 10px;
  border-radius: 7px;
  background: #fef2f2;
  color: #dc2626;
  font-size: 12px;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
}

.confirm-dialog {
  width: 400px;
  max-width: calc(100vw - 40px);
  padding: 22px;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 18px 50px rgba(15, 23, 42, 0.25);
}

.confirm-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  margin-bottom: 10px;
}

.confirm-text {
  font-size: 13px;
  line-height: 1.8;
  color: var(--muted);
  word-break: break-all;
}

.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
}

/* spinner */
.aq-spin {
  width: 14px;
  height: 14px;
  flex: none;
  border: 2px solid var(--primary-light);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: aq-spin-rot 0.8s linear infinite;
}

@keyframes aq-spin-rot {
  to {
    transform: rotate(360deg);
  }
}
</style>