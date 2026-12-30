<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import ImportDialog from './ImportDialog.vue'
import ChapterTree from './ChapterTree.vue'
import MarkdownView from './MarkdownView.vue'
import ChapterPreviewDialog from './ChapterPreviewDialog.vue'
import ScoreDetailDialog from './ScoreDetailDialog.vue'
import { getUser } from '../api/auth'
import { createProposal, listProposals } from '../api/proposals'
import {
  getParticipatedVersions,
  getRequirementByVersion,
  listReviews,
  saveSelectedChapters,
  submitReview
} from '../api/requirements'

const props = defineProps({
  step: { type: Object, required: true },
  // 完整需求对象（章节树 + 打分），由 AgentWorkspace 统一管理
  requirement: { type: Object, default: null },
  // analysis=需求分析（现状）；review=需求评审（复用本页：去评分行、右侧评审面板、通过评审）
  mode: { type: String, default: 'analysis' }
})
const emit = defineEmits(['imported', 'next'])

const isReview = computed(() => props.mode === 'review')

const tips = [
  '分析需求完整性（AI打分）',
  '各项目参与人请做需求分析，可通过[分析与提议]提交建议',
  '智能梳理要点'
]

// ===== 章节树（来自后端解析结果） =====
const chapters = computed(() => props.requirement?.chapters || [])

function findNode(nodes, id) {
  for (const node of nodes) {
    if (node.id === id) return node
    const found = findNode(node.children || [], id)
    if (found) return found
  }
  return null
}

function firstContentNode(nodes) {
  for (const node of nodes) {
    if ((node.content || '').trim()) return node
    const found = firstContentNode(node.children || [])
    if (found) return found
  }
  return nodes[0] || null
}

const selectedId = ref('')
const selectedNode = computed(() => findNode(chapters.value, selectedId.value) || firstContentNode(chapters.value))
const selectedChapter = computed(() => {
  if (!selectedNode.value) return null
  if (selectedNode.value.level === 2) return selectedNode.value
  // 向上找所属 H2 章节
  for (const chapter of chapters.value) {
    const stack = [...(chapter.children || [])]
    while (stack.length) {
      const node = stack.shift()
      if (node.id === selectedNode.value.id) return chapter
      stack.push(...(node.children || []))
    }
  }
  return null
})

// 「确定」章节落库状态
const nextSaving = ref(false)
const nextError = ref('')
let nextRunSeq = 0

// ===== 一周内参与过的版本（分析页空态展示，点击直接加载该版本分析结果）=====
const participatedVersions = ref([])
const openingVersion = ref('') // 正在加载的版本号（空 = 无加载中）
const participatedError = ref('')
let participatedSeq = 0

async function loadParticipatedVersions() {
  const seq = ++participatedSeq
  participatedError.value = ''
  try {
    const res = await getParticipatedVersions()
    if (seq !== participatedSeq) return
    participatedVersions.value = Array.isArray(res?.versions) ? res.versions : []
  } catch {
    if (seq === participatedSeq) participatedVersions.value = []
  }
}

async function openParticipatedVersion(version) {
  if (openingVersion.value || !version) return // 同步守卫：防连点
  openingVersion.value = version
  participatedError.value = ''
  try {
    const req = await getRequirementByVersion(version)
    if (openingVersion.value !== version) return
    emit('imported', req) // 复用导入链路：设 requirement，scoring 时父组件自动轮询
  } catch (err) {
    if (openingVersion.value !== version) return
    participatedError.value = err.message || '加载该版本失败，请稍后重试'
  } finally {
    if (openingVersion.value === version) openingVersion.value = ''
  }
}

function selectNode(node) {
  // 章节本身无正文时，自动落到第一个有正文的后代
  if (!(node.content || '').trim() && (node.children || []).length) {
    const target = firstContentNode(node.children) || node
    selectedId.value = target.id
    return
  }
  selectedId.value = node.id
}

// ===== 完整性评分展示 =====
const scoreOpen = ref(false)
const scoreState = computed(() => {
  const req = props.requirement
  if (!req) return 'none'
  if (req.status === 'scoring') return 'scoring'
  if (req.status === 'score_failed') return 'failed'
  if (req.total_score != null) return 'scored'
  return 'none'
})
const scoreWidth = computed(() => {
  const score = props.requirement?.total_score
  if (score == null) return '2%'
  return `${Math.max(2, Math.min(100, score))}%`
})

// ===== 导入 =====
const importOpen = ref(false)
// 入口模式：false=「导入需求文档」（同版本命中已有需求则直接展示）；true=「重新导入」（始终新导入并重新评分）
const importReimport = ref(false)

function openImport(reimport = false) {
  importReimport.value = reimport
  importOpen.value = true
}

function handleImported(req) {
  importOpen.value = false
  emit('imported', req)
}

// ===== 放大预览 =====
const previewOpen = ref(false)

// ===== 分析与提议（持久化到后端 requirement_proposals） =====
const proposalOpen = ref(false)
const dragPos = ref({ x: 0, y: 0 })
const dragging = ref(false)
let dragOrigin = null
const proposalUser = getUser()?.username || ''
const proposalType = ref('优化意见')
const proposalText = ref('')
const proposals = ref([])
const proposalsLoading = ref(false)
const proposalSubmitting = ref(false)
const proposalError = ref('')
const justSubmitted = ref(false)
const confirmOpen = ref(false)
const confirmMode = ref('other')
const pendingTarget = ref(null)
const PROPOSAL_CONTENT_MAX = 200
const PROPOSAL_CHAPTER_MAX = 50
let proposalLoadSeq = 0
let justSubmittedTimer = null

// ===== 需求评审：通过评审（持久化到后端 requirement_reviews）=====
const REVIEW_TYPE_OBJECTION = '异议'
const REVIEW_TYPE_SUGGESTION = '优化意见' // 存量类型字面量；面板分组标题显示为「优化建议」
const reviewers = ref([]) // 已通过评审人（按通过先后升序；[] = 无人通过/加载中/加载失败）
const reviewSubmitting = ref(false)
const reviewError = ref('')
const reviewTip = ref('') // 评审通过后的 AI 生成提示（阅后即焚）
let reviewTipTimer = null
let reviewersSeq = 0
const currentUserPassed = ref(false) // 本次点击「评审通过」成功后的即时状态（不依赖名单回刷）
// 当前登录人是否已通过评审（对勾变绿）：本地即时标记 或 名单回读命中
const hasPassed = computed(() => currentUserPassed.value || reviewers.value.includes(proposalUser))
const proposalsLoadError = ref('') // 评审面板级提议加载失败（区别于弹窗内 proposalError）

// ===== 需求评审：评审时间（当前节点页面加载时的静态时间，本地 24h）=====
const meetingNow = ref('') // 页面加载时生成一次，yyyy-MM-dd HH:mm:ss

// 提议查询范围：迭代版本号 trim 后非空按 version 查（跨同版本重新导入的需求行），否则按需求 id
function proposalScope() {
  const req = props.requirement
  if (!req || req.id == null) return null
  const version = typeof req.version === 'string' ? req.version.trim() : ''
  return { reqId: req.id, version }
}

function isSameProposalScope(scope) {
  const cur = proposalScope()
  return !!cur && cur.reqId === scope.reqId && cur.version === scope.version
}

async function loadProposals() {
  const scope = proposalScope()
  if (!scope) return
  const seq = ++proposalLoadSeq
  proposalsLoading.value = true
  proposalsLoadError.value = ''
  try {
    const list = await listProposals(scope.reqId, scope.version)
    if (seq !== proposalLoadSeq || !isSameProposalScope(scope)) return
    proposals.value = Array.isArray(list) ? list : []
    proposalsLoadError.value = ''
  } catch (err) {
    if (seq !== proposalLoadSeq || !isSameProposalScope(scope)) return
    proposalsLoadError.value = `评审意见加载失败：${err.message || '请稍后重试'}`
    if (proposalOpen.value) {
      proposalError.value = `已存提议加载失败：${err.message || '请稍后重试'}`
    }
  } finally {
    if (seq === proposalLoadSeq) proposalsLoading.value = false
  }
}

// 需求切换时重置章节选中、评分与提议状态（需放在 scoreOpen/proposals 声明之后）
watch(
  () => props.requirement?.id,
  (id) => {
    const first = firstContentNode(chapters.value)
    selectedId.value = first ? first.id : ''
    nextError.value = ''
    nextSaving.value = false
    nextRunSeq += 1 // 作废上一需求在途的章节保存
    proposals.value = []
    proposalLoadSeq += 1 // 作废上一需求在途的列表请求
    proposalsLoading.value = false
    proposalSubmitting.value = false
    proposalError.value = ''
    proposalOpen.value = false // 需求已切换：关闭旧弹窗，避免草稿误提交到新需求
    confirmOpen.value = false
    pendingTarget.value = null
    proposalText.value = ''
    justSubmitted.value = false
    proposalsLoadError.value = ''
    reviewers.value = []
    reviewersSeq += 1 // 作废上一需求在途的名单请求
    reviewSubmitting.value = false
    reviewError.value = ''
    currentUserPassed.value = false
    participatedError.value = ''
    scoreOpen.value = false
    previewOpen.value = false
    if (id != null) {
      loadProposals()
      if (isReview.value) {
        loadReviewers()
        meetingNow.value = formatMeetingTime(new Date()) // 当前节点页面加载时间，仅生成一次
      }
    } else if (!isReview.value) {
      loadParticipatedVersions() // 分析页空态：加载一周内参与过的版本列表
    }
  },
  { immediate: true }
)

function openProposal() {
  if (props.requirement?.id == null) return
  proposalOpen.value = true
  dragPos.value = { x: 0, y: 0 }
  justSubmitted.value = false
  clearTimeout(justSubmittedTimer)
  confirmOpen.value = false
  pendingTarget.value = null
  proposalError.value = ''
  proposals.value = []
  loadProposals() // 每次打开都重新 GET，展示最新已存提议
}

function closeProposal() {
  proposalOpen.value = false
  confirmOpen.value = false
  pendingTarget.value = null
}

function requestClose() {
  if (proposalSubmitting.value) return // 提交中不关闭，避免在途 POST 期间丢草稿
  if (proposalText.value.trim()) {
    confirmMode.value = 'close'
    pendingTarget.value = null
    confirmOpen.value = true
    return
  }
  closeProposal()
}

function handleOutsideClick(event) {
  if (!proposalOpen.value || confirmOpen.value || proposalSubmitting.value) return
  if (event.target.closest?.('.proposal-dialog')) return
  if (!proposalText.value.trim()) return
  event.stopPropagation()
  event.preventDefault()
  confirmMode.value = 'other'
  pendingTarget.value = event.target
  confirmOpen.value = true
}

async function replayPendingAction(target) {
  if (!target) return
  await nextTick()
  target.click?.()
}

async function confirmSubmit() {
  const mode = confirmMode.value
  const target = mode === 'other' ? pendingTarget.value : null
  confirmOpen.value = false
  pendingTarget.value = null
  const ok = await submitProposal()
  if (!ok) return // 提交失败：主弹窗与草稿保留，内联展示错误
  closeProposal()
  if (target) replayPendingAction(target)
}

function confirmDiscard() {
  proposalText.value = ''
  const target = confirmMode.value === 'other' ? pendingTarget.value : null
  closeProposal()
  if (target) replayPendingAction(target)
}

function cancelConfirm() {
  confirmOpen.value = false
  pendingTarget.value = null
}

function startDrag(event) {
  if (event.button !== 0) return
  dragOrigin = {
    pointerX: event.clientX,
    pointerY: event.clientY,
    x: dragPos.value.x,
    y: dragPos.value.y
  }
  dragging.value = true
  window.addEventListener('pointermove', onDrag)
  window.addEventListener('pointerup', stopDrag)
  event.preventDefault()
}

function onDrag(event) {
  if (!dragging.value || !dragOrigin) return
  const maxX = Math.max(60, window.innerWidth / 2 - 80)
  const maxY = Math.max(60, window.innerHeight / 2 - 80)
  const x = dragOrigin.x + event.clientX - dragOrigin.pointerX
  const y = dragOrigin.y + event.clientY - dragOrigin.pointerY
  dragPos.value = {
    x: Math.max(-maxX, Math.min(maxX, x)),
    y: Math.max(-maxY, Math.min(maxY, y))
  }
}

function stopDrag() {
  dragging.value = false
  dragOrigin = null
  window.removeEventListener('pointermove', onDrag)
  window.removeEventListener('pointerup', stopDrag)
}

onMounted(() => {
  window.addEventListener('click', handleOutsideClick, true)
})

onBeforeUnmount(() => {
  stopDrag()
  clearTimeout(justSubmittedTimer)
  clearTimeout(reviewTipTimer)
  proposalLoadSeq += 1 // 作废在途请求
  nextRunSeq += 1 // 卸载后在途保存不再 emit('next')
  reviewersSeq += 1 // 卸载后在途名单请求作废
  window.removeEventListener('click', handleOutsideClick, true)
})

function buildProposalChapter(node) {
  const raw = node.no ? `${node.no} ${node.plain_title || ''}` : node.plain_title || ''
  return [...raw.trim()].slice(0, PROPOSAL_CHAPTER_MAX).join('') || '未命名章节'
}

function formatProposalTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// 本地时间 24 小时制：yyyy-MM-dd HH:mm:ss
function formatMeetingTime(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}


// ===== 评审面板：按当前展示章节联动过滤（章节键=提交时同一 buildProposalChapter 结果）=====
const reviewChapterKey = computed(() =>
  selectedNode.value ? buildProposalChapter(selectedNode.value) : ''
)
const chapterObjections = computed(() =>
  proposals.value.filter(
    (p) => p.proposal_type === REVIEW_TYPE_OBJECTION && p.chapter === reviewChapterKey.value
  )
)
const chapterSuggestions = computed(() =>
  proposals.value.filter(
    (p) => p.proposal_type === REVIEW_TYPE_SUGGESTION && p.chapter === reviewChapterKey.value
  )
)

async function loadReviewers() {
  const id = props.requirement?.id
  const seq = ++reviewersSeq
  if (id == null) {
    reviewers.value = []
    return
  }
  try {
    const list = await listReviews(id)
    if (seq !== reviewersSeq || props.requirement?.id !== id) return
    // 后端按 reviewed_at desc 返回（最近通过在前），反转为通过先后升序依次展示
    reviewers.value = (Array.isArray(list) ? list : [])
      .map((item) => item?.reviewer)
      .filter(Boolean)
      .reverse()
  } catch {
    /* 失败保持现状：切换需求时已重置为空；通过成功后回刷失败也不清空既有名单 */
  }
}

async function passReview() {
  const reqId = props.requirement?.id
  if (reqId == null || reviewSubmitting.value) return // 同步守卫：disabled 生效前连点也拦住
  reviewSubmitting.value = true
  reviewError.value = ''
  try {
    await submitReview(reqId)
    if (props.requirement?.id !== reqId) return
    currentUserPassed.value = true // 点击后对勾立即变绿（数据库评审信息已由后端更新）
    // 重新拉取名单：loadReviewers 自增 reviewersSeq，自动作废在途的旧名单 GET
    loadReviewers()
    // 后端已自动触发 AI 生成测试点（test_point_generations），轻提示引导去第 2 步查看
    reviewTip.value = '已自动触发 AI 生成测试点，请到「AI测试点管理」查看'
    clearTimeout(reviewTipTimer)
    reviewTipTimer = setTimeout(() => (reviewTip.value = ''), 6000)
  } catch (err) {
    if (props.requirement?.id !== reqId) return
    reviewError.value = `通过评审失败：${err.message || '请稍后重试'}`
  } finally {
    if (props.requirement?.id === reqId) reviewSubmitting.value = false
  }
}

async function submitProposal() {
  const node = selectedNode.value
  const reqId = props.requirement?.id
  const content = [...proposalText.value.trim()].slice(0, PROPOSAL_CONTENT_MAX).join('')
  if (!content || !node || reqId == null || proposalSubmitting.value) return false
  proposalSubmitting.value = true
  proposalError.value = ''
  try {
    const saved = await createProposal({
      requirementId: reqId,
      proposalType: proposalType.value,
      chapter: buildProposalChapter(node),
      content
    })
    // 成功：弹窗仍开着且需求未切换时，把服务端返回条目追加顶部并清空输入
    if (proposalOpen.value && props.requirement?.id === reqId) {
      proposals.value.unshift(saved)
      proposalText.value = ''
      justSubmitted.value = true
      clearTimeout(justSubmittedTimer)
      justSubmittedTimer = setTimeout(() => {
        justSubmitted.value = false
      }, 1800)
    }
    return true
  } catch (err) {
    if (proposalOpen.value && props.requirement?.id === reqId) {
      proposalError.value = `提交失败：${err.message || '请稍后重试'}`
    }
    return false
  } finally {
    if (props.requirement?.id === reqId) proposalSubmitting.value = false
  }
}

// ===== 确定：门槛校验 + 确认章节落库（全量覆盖）后进入需求评审 =====
// 门槛1：打分完成（status=scored）才允许点「确定」
const nextGate = computed(() => {
  const req = props.requirement
  if (!req) return { blocked: true, hint: '' }
  if (req.status === 'scoring') return { blocked: true, hint: 'AI 打分中，完成后可点击「确定」' }
  if (req.status === 'score_failed') return { blocked: true, hint: '打分失败，请使用「重新导入」重新评分' }
  if (req.status !== 'scored') return { blocked: true, hint: '需求尚未完成打分，暂不能确定' }
  return { blocked: false, hint: '' }
})

// content-foot 左侧提示：打分门槛提示优先，其次为操作产生的内联错误
const footHint = computed(() => nextGate.value.hint || nextError.value)

// 扁平化：所选章 + 全部子节还原为一段独立 Markdown（标题行用 # 级数还原层级；title 已含编号，勿再拼 no）
function flattenChapterContent(root) {
  const blocks = []
  const walk = (node) => {
    const marks = '#'.repeat(Math.min(6, Math.max(1, node.level || 2)))
    const heading = `${marks} ${(node.title || node.plain_title || '').trim()}`.trimEnd()
    const body = (node.content || '').trim()
    blocks.push(body ? `${heading}\n\n${body}` : heading)
    for (const child of node.children || []) walk(child)
  }
  walk(root)
  return blocks.join('\n\n')
}

function buildSelectedChapterItem(node) {
  return {
    node_id: node.id,
    chapter_no: node.no ? [...node.no].slice(0, 32).join('') : null,
    title: [...(node.plain_title || node.title || '未命名章节')].slice(0, 255).join('') || '未命名章节',
    content: flattenChapterContent(node),
    level: node.level || 2
  }
}

async function goNext() {
  if (nextSaving.value) return // 同步守卫：按钮 disabled 生效前的连点也会被拦
  nextError.value = ''
  const req = props.requirement
  if (!req || nextGate.value.blocked) return
  // 文档全部顶层章节（含子节正文）落库，供后续 AI 按章节分析测试点
  const picked = chapters.value
  if (!picked.length) {
    nextError.value = '当前文档无章节内容，请重新导入'
    return
  }
  const seq = ++nextRunSeq
  const reqId = req.id
  nextSaving.value = true
  try {
    await saveSelectedChapters(reqId, picked.map(buildSelectedChapterItem))
    if (seq !== nextRunSeq || props.requirement?.id !== reqId) return
    emit('next')
  } catch (err) {
    if (seq !== nextRunSeq || props.requirement?.id !== reqId) return
    nextError.value = `章节保存失败：${err.message || '请稍后重试'}`
  } finally {
    if (seq === nextRunSeq) nextSaving.value = false
  }
}
</script>

<template>
  <section class="import-card">
    <!-- 节点横幅：文字标识当前节点；评审模式下同一行内按序展示 完整性评分（紧跟版本号）+ 评审时间 + 评审对勾 + 已通过评审人 -->
    <div class="stage-banner">
      <AppIcon name="list" :size="15" />
      <strong>{{ isReview ? '在线评审-需求会议评审' : '在线评审-需求分析' }}</strong>
      <span v-if="requirement?.version" class="stage-version">{{ requirement.version }}</span>
      <template v-if="isReview && requirement">
        <!-- 完整性评分：紧跟版本号后展示，点击查看打分详情（复用分析页评分 chip） -->
        <button
          class="tips-score-inline score-chip"
          :class="[scoreState, { clickable: scoreState === 'scored' || scoreState === 'failed' }]"
          :disabled="scoreState === 'none' || scoreState === 'scoring'"
          :title="scoreState === 'scored' || scoreState === 'failed' ? '点击查看打分详情' : ''"
          @click="scoreOpen = true"
        >
          <span>完整性评分</span>
          <template v-if="scoreState === 'scored'">
            <strong>{{ requirement.total_score }}<span>分</span></strong>
            <div class="score-bar"><span :style="{ width: scoreWidth }"></span></div>
          </template>
          <template v-else-if="scoreState === 'scoring'">
            <strong class="score-pending"><AppIcon name="refresh" :size="13" class="spin" />评分中</strong>
          </template>
          <template v-else-if="scoreState === 'failed'">
            <strong class="score-failed">失败</strong>
          </template>
          <template v-else>
            <strong class="score-empty">--<span>分</span></strong>
          </template>
        </button>

        <span class="stage-sep"></span>
        <span class="stage-time">评审时间：{{ meetingNow }}</span>
        <span class="pass-group">
          <span class="pass-check-wrap">
            <button
              class="pass-check-btn"
              :class="{ passed: hasPassed }"
              :data-tip="hasPassed ? '已通过评审' : '评审通过'"
              :disabled="reviewSubmitting"
              aria-label="评审通过"
              @click="passReview"
            >
              <AppIcon :name="reviewSubmitting ? 'refresh' : 'check'" :size="14" :class="{ spin: reviewSubmitting }" />
            </button>
          </span>
          <span v-if="reviewers.length" class="reviewer-list">
            <span class="reviewer-label">已通过：</span>{{ reviewers.join('、') }}
          </span>
        </span>
        <span v-if="reviewError" class="foot-hint error" role="alert">{{ reviewError }}</span>
        <span v-if="reviewTip" class="foot-hint ai-tip" role="status">{{ reviewTip }}</span>
      </template>
    </div>

    <header v-if="!isReview" class="action-bar">
      <!-- 完整性评分：点击查看打分详情 -->
      <button
        class="tips-score-inline score-chip"
        :class="[scoreState, { clickable: scoreState === 'scored' || scoreState === 'failed' }]"
        :disabled="scoreState === 'none' || scoreState === 'scoring'"
        :title="scoreState === 'scored' || scoreState === 'failed' ? '点击查看打分详情' : ''"
        @click="scoreOpen = true"
      >
        <span>完整性评分</span>
        <template v-if="scoreState === 'scored'">
          <strong>{{ requirement.total_score }}<span>分</span></strong>
          <div class="score-bar"><span :style="{ width: scoreWidth }"></span></div>
        </template>
        <template v-else-if="scoreState === 'scoring'">
          <strong class="score-pending"><AppIcon name="refresh" :size="13" class="spin" />评分中</strong>
        </template>
        <template v-else-if="scoreState === 'failed'">
          <strong class="score-failed">失败</strong>
        </template>
        <template v-else>
          <strong class="score-empty">--<span>分</span></strong>
        </template>
      </button>

      <!-- 重新导入：仅悬浮时展示文字 -->
      <button v-if="requirement" class="reimport-icon" aria-label="重新导入" @click="openImport(true)">
        <AppIcon name="refresh" :size="14" />
        <span class="reimport-tip">重新导入</span>
      </button>

      <div class="tips-inline">
        <ol class="tips-list">
          <li v-for="(tip, index) in tips" :key="tip">
            <span class="tips-num">{{ index + 1 }}</span>
            <span>{{ tip }}</span>
          </li>
        </ol>
        <span v-if="requirement?.cache_hit" class="tips-cache-hit" role="status">
          <AppIcon name="check" :size="13" />
          <span>版本已有记录，直接展示</span>
        </span>
      </div>
    </header>

    <div v-if="!requirement" class="empty-state">
      <AppIcon :name="isReview ? 'chat' : 'file'" :size="34" />
      <p>{{ isReview ? '暂无可评审的需求' : '尚未导入需求文档' }}</p>
      <span>{{ isReview
        ? '请先切换到「需求分析」节点，完成需求文档导入后再进入需求评审'
        : '点击下方「导入需求文档」，上传 Markdown 需求文档，AI 将自动解析章节结构并完成完整性评分' }}</span>
      <div v-if="!isReview && participatedVersions.length" class="participated-block">
        <span class="participated-line">您一周内参与需求评审的版本有</span>
        <span class="participated-versions">
          <button
            v-for="v in participatedVersions"
            :key="v"
            class="version-chip"
            :disabled="!!openingVersion"
            @click="openParticipatedVersion(v)"
          >
            <AppIcon :name="openingVersion === v ? 'refresh' : 'link'" :size="12" :class="{ spin: openingVersion === v }" />
            {{ v }}
          </button>
        </span>
      </div>
      <p v-if="participatedError" class="participated-error" role="alert">{{ participatedError }}</p>
      <button v-if="!isReview" class="next-btn" @click="openImport()">导入需求文档</button>
    </div>

    <div v-else class="import-body">
      <nav class="chapter-panel">
        <div class="chapter-head">
          <span>章节</span>
        </div>
        <div class="chapter-scroll">
          <ChapterTree
            :nodes="chapters"
            :selected-id="selectedId"
            @select="selectNode"
          />
        </div>
      </nav>

      <section class="content-panel" :class="{ 'review-mode': isReview }">
        <div class="content-head">
          <div>
            <h3>
              {{ selectedNode?.no ? `${selectedNode.no} ` : '' }}{{ selectedNode?.plain_title || '请选择章节' }}
            </h3>
            <p>{{ selectedChapter?.plain_title }} · 来自「{{ requirement.source_filename }}」需求文档</p>
          </div>
          <div class="head-actions">
            <button v-if="!isReview" class="proposal-btn" title="对该章节提出异议或优化意见" @click="openProposal">
              <AppIcon name="chat" :size="14" />分析与提议
              <span v-if="proposals.length" class="proposal-count">{{ proposals.length }}</span>
            </button>
            <button class="preview-btn" title="放大预览当前章节内容" @click="previewOpen = true">
              <AppIcon name="zoom-in" :size="14" />放大预览
            </button>
          </div>
        </div>
        <div class="content-scroll">
          <MarkdownView :source="selectedNode?.content || ''" empty-text="该章节暂无正文，请选择其下的小节查看内容" />
        </div>
        <div v-if="!isReview" class="content-foot">
          <span v-if="footHint" class="foot-hint" :class="{ error: !nextGate.hint }" role="alert">{{ footHint }}</span>
          <button
            class="next-btn"
            :disabled="nextGate.blocked || nextSaving"
            @click="goNext"
          >{{ nextSaving ? '保存中…' : '确定' }}</button>
        </div>

        <aside v-if="isReview" class="review-panel">
          <div v-if="proposalsLoadError" class="proposal-error review-load-error" role="alert">
            <span>{{ proposalsLoadError }}</span>
            <button class="review-retry" @click="loadProposals">重试</button>
          </div>
          <div v-else-if="proposalsLoading && !proposals.length" class="proposal-empty">正在加载已提交提议…</div>
          <template v-else>
            <section class="review-group">
              <header class="review-group-head">
                <span class="review-dot objection"></span>
                <strong>异议</strong>
                <small>{{ chapterObjections.length }} 条</small>
              </header>
              <div v-if="chapterObjections.length" class="review-list">
                <article v-for="item in chapterObjections" :key="item.id" class="review-item objection">
                  <div class="proposal-meta">
                    <span class="role-tag">{{ item.proposer }}</span>
                    <small class="review-time">{{ formatProposalTime(item.proposed_at) }}</small>
                  </div>
                  <p>{{ item.content }}</p>
                </article>
              </div>
              <div v-else class="proposal-empty">暂无异议</div>
            </section>
            <section class="review-group">
              <header class="review-group-head">
                <span class="review-dot suggest"></span>
                <strong>优化建议</strong>
                <small>{{ chapterSuggestions.length }} 条</small>
              </header>
              <div v-if="chapterSuggestions.length" class="review-list">
                <article v-for="item in chapterSuggestions" :key="item.id" class="review-item suggest">
                  <div class="proposal-meta">
                    <span class="role-tag">{{ item.proposer }}</span>
                    <small class="review-time">{{ formatProposalTime(item.proposed_at) }}</small>
                  </div>
                  <p>{{ item.content }}</p>
                </article>
              </div>
              <div v-else class="proposal-empty">暂无优化建议</div>
            </section>
          </template>
        </aside>
      </section>
    </div>

    <div v-if="proposalOpen" class="proposal-mask">
      <div
        class="proposal-dialog"
        :class="{ dragging }"
        :style="{ transform: `translate(${dragPos.x}px, ${dragPos.y}px)` }"
      >
        <header class="dialog-head" title="按住标题栏可拖动窗口" @pointerdown="startDrag">
          <span class="dialog-icon"><AppIcon name="chat" :size="18" /></span>
          <div>
            <h3>分析与提议</h3>
            <p>
              {{ selectedNode?.no ? `${selectedNode.no} ` : '' }}{{ selectedNode?.plain_title }} · 需求内容
            </p>
          </div>
          <button class="dialog-close" title="关闭" @click="requestClose">
            <AppIcon name="close" :size="17" />
          </button>
        </header>

        <div class="dialog-body">
          <div class="field-row">
            <span class="field-label">提出人</span>
            <span class="proposer-name">{{ proposalUser || '当前登录用户' }}</span>
          </div>
          <div class="field-row">
            <span class="field-label">类型</span>
            <div class="chip-group">
              <button
                v-for="type in ['异议', '优化意见']"
                :key="type"
                class="choice-chip"
                :class="{ active: proposalType === type }"
                @click="proposalType = type"
              >{{ type }}</button>
            </div>
          </div>
          <textarea
            v-model="proposalText"
            class="proposal-input"
            :maxlength="PROPOSAL_CONTENT_MAX"
            placeholder="请描述你对本章节内容的异议或优化意见，便于需求评审时逐条确认…"
          ></textarea>

          <p v-if="proposalError" class="proposal-error" role="alert">{{ proposalError }}</p>

          <div class="proposal-list-head">
            <span>已提交提议</span>
            <small>{{ proposals.length }} 条</small>
          </div>
          <div v-if="proposalsLoading && !proposals.length" class="proposal-empty">正在加载已存提议…</div>
          <div v-else-if="proposals.length" class="proposal-list">
            <div v-for="item in proposals" :key="item.id" class="proposal-item">
              <div class="proposal-meta">
                <span class="role-tag">{{ item.proposer }}</span>
                <span class="type-tag" :class="item.proposal_type === '异议' ? 'object' : 'suggest'">{{ item.proposal_type }}</span>
                <small :title="item.chapter">{{ item.chapter }}</small>
              </div>
              <p>{{ item.content }}</p>
              <small class="proposal-time">{{ formatProposalTime(item.proposed_at) }}</small>
            </div>
          </div>
          <div v-else class="proposal-empty">暂无提议，欢迎提交第一条意见</div>
        </div>

        <footer class="dialog-foot">
          <span v-if="justSubmitted" class="submit-tip"><AppIcon name="check" :size="13" />已提交，评审时将同步展示</span>
          <button class="ghost-btn" @click="requestClose">关闭</button>
          <button
            class="next-btn"
            :disabled="!proposalText.trim() || proposalSubmitting || proposalsLoading"
            @click="submitProposal"
          >{{ proposalSubmitting ? '提交中…' : '提交提议' }}</button>
        </footer>
      </div>
    </div>

    <div v-if="confirmOpen" class="confirm-mask">
      <div class="confirm-dialog">
        <div class="confirm-icon"><AppIcon name="edit" :size="20" /></div>
        <h3>提议尚未提交</h3>
        <p>您填写的提议内容未提交，不提交会丢失，是否提交？</p>
        <div class="confirm-actions">
          <button class="ghost-btn" @click="cancelConfirm">继续填写</button>
          <button class="ghost-btn danger" @click="confirmDiscard">放弃填写</button>
          <button class="next-btn" :disabled="proposalSubmitting" @click="confirmSubmit">{{ confirmMode === 'close' ? '提交并关闭' : '提交并继续' }}</button>
        </div>
      </div>
    </div>

    <ImportDialog
      v-if="!isReview"
      :open="importOpen"
      :reimport="importReimport"
      @close="importOpen = false"
      @imported="handleImported"
    />

    <ScoreDetailDialog
      :open="scoreOpen"
      :requirement="requirement"
      @close="scoreOpen = false"
    />

    <ChapterPreviewDialog
      :open="previewOpen"
      :title="selectedNode ? `${selectedNode.no ? `${selectedNode.no} ` : ''}${selectedNode.plain_title}` : ''"
      :subtitle="`${selectedChapter?.plain_title || ''} · 来自「${requirement?.source_filename || ''}」需求文档`"
      :source="selectedNode?.content || ''"
      @close="previewOpen = false"
    />
  </section>
</template>

<style scoped>
.import-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.action-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
  flex-wrap: wrap;
  padding: 10px 18px;
  border-bottom: 1px solid var(--border);
}

.tips-cache-hit {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.5;
  color: #dc2626;
}

.tips-cache-hit :deep(.app-icon) {
  flex: none;
  color: #0f9d6e;
}

.tips-inline {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1;
  padding: 6px 12px;
  border-radius: 9px;
  border: 1px dashed #c9d9fb;
  background: linear-gradient(160deg, #f6f9ff, #eaf2ff);
}

.tips-score-inline {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: none;
  padding: 5px 10px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid #dbe7ff;
}

.tips-score-inline > span {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}

.tips-score-inline strong {
  font-size: 17px;
  line-height: 1;
  color: var(--primary-dark);
}

.tips-score-inline strong span {
  margin-left: 1px;
  font-size: 10px;
  font-weight: 500;
}

.tips-score-inline .score-bar {
  width: 56px;
  height: 5px;
}

/* 评分按钮状态 */
button.tips-score-inline {
  font-family: inherit;
  cursor: default;
}

button.tips-score-inline.clickable {
  cursor: pointer;
  transition: box-shadow 0.2s, transform 0.2s;
}

button.tips-score-inline.clickable:hover {
  border-color: var(--primary);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}

.score-pending {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px !important;
  color: #b45309 !important;
}

.score-failed {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 14px !important;
  color: #dc2626 !important;
}

.score-empty {
  color: #94a3b8 !important;
}

.spin {
  animation: aq-spin 1s linear infinite;
}

@keyframes aq-spin {
  to {
    transform: rotate(360deg);
  }
}

.reimport-icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  flex: none;
  border: 1px dashed #c9d9fb;
  border-radius: 8px;
  background: #fff;
  color: var(--primary);
  cursor: pointer;
  transition: all 0.15s;
}

.reimport-icon:hover {
  background: var(--primary-tint);
  border-style: solid;
  border-color: var(--primary);
}

.reimport-tip {
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  padding: 4px 9px;
  border-radius: 6px;
  background: #1e293b;
  color: #fff;
  font-size: 11px;
  white-space: nowrap;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: 50;
  transition: opacity 0.15s;
}

.reimport-icon:hover .reimport-tip {
  opacity: 1;
  visibility: visible;
}

.empty-state {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px 20px;
  color: #94a3b8;
}

.empty-state p {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-strong);
}

.empty-state span {
  max-width: 420px;
  text-align: center;
  font-size: 12px;
  line-height: 1.7;
  color: var(--muted);
}

.empty-state .next-btn {
  margin-top: 10px;
}

.participated-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 560px;
  margin-top: 6px;
}

.participated-line {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-strong);
}

.participated-versions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.version-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border: 1px solid #c9d9fb;
  border-radius: 999px;
  background: linear-gradient(160deg, #f6f9ff, #eaf2ff);
  color: var(--primary-dark);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
}

.version-chip:hover:not(:disabled) {
  border-color: var(--primary);
  background: var(--primary-light);
  transform: translateY(-1px);
}

.version-chip:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.participated-error {
  margin: 0;
  font-size: 11.5px;
  color: #dc2626;
}

.import-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  gap: 12px;
  padding: 14px 18px 16px;
}

.tips-list {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  list-style: none;
  margin: 0;
  padding: 0;
  min-width: 0;
}

.tips-list li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  font-size: 11px;
  line-height: 1.5;
  color: #475569;
}

.tips-num {
  display: grid;
  place-items: center;
  width: 17px;
  height: 17px;
  flex: none;
  border-radius: 5px;
  background: #fff;
  color: var(--primary);
  font-size: 10px;
  font-weight: 700;
  box-shadow: var(--shadow-sm);
}

.score-bar {
  height: 6px;
  border-radius: 6px;
  background: #e2eafb;
  overflow: hidden;
}

.score-bar span {
  display: block;
  height: 100%;
  border-radius: 6px;
  background: linear-gradient(90deg, #60a5fa, var(--primary));
}

.chapter-panel {
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 10px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: #fff;
}

.chapter-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 8px;
  border-bottom: 1px dashed var(--border);
  font-size: 12px;
  font-weight: 700;
  color: var(--text-strong);
}

.chapter-head small {
  font-size: 10.5px;
  font-weight: 500;
  color: var(--muted);
}

.chapter-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-top: 6px;
}

.content-panel {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: #fff;
}

.content-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 13px;
  border-bottom: 1px dashed var(--border);
}

.content-head h3 {
  margin: 0;
  font-size: 15px;
  color: var(--text-strong);
}

.content-head p {
  margin: 5px 0 0;
  font-size: 11px;
  color: var(--muted);
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.proposal-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid #c9d9fb;
  border-radius: 8px;
  background: var(--primary-tint);
  color: var(--primary-dark);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.proposal-btn:hover {
  border-color: var(--primary);
  background: var(--primary-light);
}

.preview-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 1px solid #d5e1fa;
  border-radius: 8px;
  background: #fff;
  color: var(--primary-dark);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.preview-btn:hover {
  border-color: var(--primary);
  background: var(--primary-tint);
}

.proposal-count {
  display: grid;
  place-items: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  font-size: 9px;
}

.content-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 2px;
}

.content-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--border);
}

.foot-hint {
  margin-right: auto;
  min-width: 0;
  flex: 1;
  font-size: 11.5px;
  line-height: 1.5;
  color: #b45309;
}

.foot-hint.error {
  color: #dc2626;
}

/* 评审通过后的 AI 生成提示（绿色小字） */
.foot-hint.ai-tip {
  color: #15803d;
}

/* ===== 评审模式：内容列 + 右侧评审面板（仅 .content-panel.review-mode 命中） ===== */
.content-panel.review-mode {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  grid-template-rows: auto minmax(0, 1fr) auto;
  column-gap: 16px;
}
.content-panel.review-mode .content-head { grid-column: 1 / -1; grid-row: 1; }
.content-panel.review-mode .content-scroll { grid-column: 1; grid-row: 2; }
.content-panel.review-mode .content-foot { grid-column: 1; grid-row: 3; }
.content-panel.review-mode .review-panel {
  grid-column: 2;
  grid-row: 2 / 4;
}

.review-panel {
  min-height: 0;               /* grid/flex 子项必须，否则 overflow-y 不生效 */
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px 2px 4px 14px;  /* 顶部对齐 content-scroll 的 padding-top */
  border-left: 1px dashed var(--border);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.review-group { flex: none; }
.review-group-head {
  display: flex; align-items: center; gap: 7px;
  padding-bottom: 8px; border-bottom: 1px dashed var(--border);
}
.review-group-head strong { font-size: 12.5px; color: var(--text-strong); }
.review-group-head small { margin-left: auto; font-size: 10.5px; color: var(--muted); }
.review-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.review-dot.objection { background: #f59e0b; }
.review-dot.suggest { background: #8b5cf6; }
.review-list { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.review-item {
  padding: 9px 11px; border: 1px solid var(--border); border-radius: 10px; background: #fbfcff;
}
.review-item.objection { border-left: 3px solid #f59e0b; }
.review-item.suggest { border-left: 3px solid #8b5cf6; }
.review-item p {
  margin: 6px 0 0; font-size: 11.5px; line-height: 1.6; color: #475569;
  white-space: pre-wrap; word-break: break-word;
}
.review-time { margin-left: auto; flex: none; font-size: 10px; color: var(--muted); white-space: nowrap; }
.review-group .proposal-empty { margin-top: 8px; padding: 12px; }
.review-load-error { display: flex; align-items: center; gap: 8px; margin: 0; }
.review-retry {
  margin-left: auto; flex: none; height: 24px; padding: 0 10px;
  border: 1px solid #d5e1fa; border-radius: 7px; background: #fff;
  color: var(--primary-dark); font-size: 11px;
}

/* ===== 节点横幅：文字标识当前节点；评审模式同一行展示 评审时间 + 对勾 + 已通过名单 ===== */
.stage-banner {
  display: flex; align-items: center; gap: 8px; flex: none;
  margin: 10px 18px 0; padding: 8px 14px;
  border: 1px dashed #c9d9fb; border-radius: 9px;
  background: linear-gradient(160deg, #f6f9ff, #eaf2ff);
  color: var(--primary-dark); font-size: 13px; font-weight: 600;
  min-width: 0;
}
.stage-banner :deep(.app-icon) { flex: none; color: var(--primary); }
.stage-banner > strong { flex: none; white-space: nowrap; }
.stage-version {
  flex: none;
  padding: 2px 10px;
  border: 1px solid #dbe7ff;
  border-radius: 999px;
  background: #fff;
  color: var(--primary-dark);
  font-size: 11.5px;
  font-weight: 600;
}
.stage-sep { width: 1px; height: 14px; background: #c9d9fb; flex: none; }
.stage-time { flex: none; font-size: 11.5px; font-weight: 600; color: #475569; white-space: nowrap; font-variant-numeric: tabular-nums; }
.stage-banner .foot-hint.error { flex: none; }
/* 评审横幅内的完整性评分 chip：复用分析页样式并压缩尺寸贴合横幅 */
.stage-banner .tips-score-inline {
  flex: none;
  padding: 3px 9px;
  border-radius: 8px;
}
.stage-banner .tips-score-inline > span { font-size: 10.5px; }
.stage-banner .tips-score-inline strong { font-size: 14px; }
.stage-banner .tips-score-inline .score-bar { width: 44px; height: 4px; }

.pass-group { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 0 1 auto; }
.pass-check-wrap { position: relative; flex: none; display: inline-flex; }
.pass-check-btn {
  position: relative;
  display: grid; place-items: center; flex: none; width: 24px; height: 24px;
  border: 1.5px solid #cbd5e1; border-radius: 7px; background: #fff; color: #cbd5e1;
  cursor: pointer; transition: all 0.18s ease;
}
.pass-check-btn:hover:not(:disabled) {
  border-color: #12a87a; color: #12a87a; background: #f0fbf6;
  transform: translateY(-1px); box-shadow: 0 3px 8px rgba(15, 157, 110, 0.18);
}
.pass-check-btn:active:not(:disabled) { transform: scale(0.9); }
.pass-check-btn.passed {
  border-color: #0f9d6e;
  background: linear-gradient(135deg, #17b183, #0f9d6e);
  color: #fff;
  box-shadow: 0 2px 8px rgba(15, 157, 110, 0.35);
}
.pass-check-btn.passed:hover:not(:disabled) { background: linear-gradient(135deg, #1bc494, #12a87a); }
.pass-check-btn.passed .app-icon { animation: pass-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
.pass-check-btn:disabled { opacity: 0.6; cursor: not-allowed; }
/* 悬浮气泡提示（横幅内按钮，气泡向下弹出避免被卡片顶部裁切）：未通过=「评审通过」，已通过=「已通过评审」 */
.pass-check-btn::after {
  content: attr(data-tip);
  position: absolute; top: calc(100% + 7px); left: 50%;
  transform: translateX(-50%) translateY(-2px);
  padding: 3px 9px; border-radius: 6px;
  background: #334155; color: #fff; font-size: 10.5px; font-weight: 500;
  white-space: nowrap; pointer-events: none;
  opacity: 0; transition: opacity 0.15s ease, transform 0.15s ease;
  z-index: 20;
}
.pass-check-btn::before {
  content: ''; position: absolute; top: calc(100% + 3px); left: 50%;
  transform: translateX(-50%) translateY(-2px);
  border: 4px solid transparent; border-bottom-color: #334155;
  opacity: 0; transition: opacity 0.15s ease, transform 0.15s ease; pointer-events: none;
  z-index: 20;
}
.pass-check-btn:hover::after, .pass-check-btn:hover::before {
  opacity: 1; transform: translateX(-50%) translateY(0);
}
@keyframes pass-pop {
  0% { transform: scale(0.5); }
  60% { transform: scale(1.25); }
  100% { transform: scale(1); }
}
.reviewer-list {
  min-width: 0; flex: 0 1 auto; font-size: 11.5px; font-weight: 600; line-height: 1.5;
  color: var(--text-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.reviewer-label { font-weight: 500; color: var(--muted); }
.ghost-btn:disabled { opacity: 0.5; cursor: not-allowed; }

.next-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 32px;
  padding: 0 18px;
  border: 1px solid var(--primary);
  border-radius: 9px;
  background: var(--primary);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  box-shadow: 0 6px 14px rgba(37, 99, 235, 0.25);
  cursor: pointer;
}

.next-btn:hover {
  background: var(--primary-dark);
}

.next-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  box-shadow: none;
}

.proposal-mask {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  background: rgba(15, 23, 42, 0.16);
  pointer-events: none;
}

.proposal-dialog {
  pointer-events: auto;
  width: min(520px, calc(100vw - 32px));
  max-height: min(680px, calc(100vh - 48px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.25);
}

.dialog-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  padding: 15px 18px;
  border-bottom: 1px solid var(--border);
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.proposal-dialog.dragging .dialog-head {
  cursor: grabbing;
}

.dialog-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  background: var(--primary-light);
  color: var(--primary);
}

.dialog-head h3 {
  margin: 0;
  font-size: 15px;
  color: var(--text-strong);
}

.dialog-head p {
  margin: 3px 0 0;
  font-size: 11px;
  color: var(--muted);
}

.dialog-close {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
  border: 0;
  border-radius: 8px;
  background: #f3f7ff;
  color: var(--muted);
  cursor: pointer;
}

.dialog-close:hover {
  background: var(--primary-light);
  color: var(--primary-dark);
}

.dialog-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 18px;
}

.field-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.field-label {
  width: 44px;
  flex: none;
  font-size: 12px;
  color: var(--muted);
}

.chip-group {
  display: flex;
  gap: 8px;
}

.choice-chip {
  padding: 6px 13px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: #fff;
  color: var(--muted);
  font-size: 11.5px;
  cursor: pointer;
}

.choice-chip:hover {
  border-color: var(--primary);
  color: var(--primary-dark);
}

.choice-chip.active {
  border-color: var(--primary);
  background: var(--primary-light);
  color: var(--primary-dark);
  font-weight: 600;
}

.proposal-input {
  width: 100%;
  min-height: 86px;
  resize: vertical;
  padding: 11px 12px;
  border: 1px solid #d9e3fa;
  border-radius: 10px;
  background: #fbfcff;
  color: var(--text);
  font-size: 12.5px;
  line-height: 1.7;
}

.proposal-input::placeholder {
  color: #a3b1c9;
}

.proposal-list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 16px 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-strong);
}

.proposal-list-head small {
  font-weight: 400;
  color: var(--muted);
}

.proposal-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.proposal-item {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fbfcff;
}

.proposal-meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.role-tag,
.type-tag {
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  flex: none;
  white-space: nowrap;
}

.role-tag {
  background: #e9f1ff;
  color: var(--primary-dark);
}

.type-tag.object {
  background: #fff3e0;
  color: #b45309;
}

.type-tag.suggest {
  background: #f1eaff;
  color: #7c3aed;
}

.proposal-meta small {
  margin-left: auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: var(--muted);
}

.proposer-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-strong);
}

.proposal-error {
  margin: 10px 0 0;
  padding: 7px 10px;
  border-radius: 8px;
  background: #fff1f1;
  color: #dc2626;
  font-size: 11.5px;
  line-height: 1.5;
}

.proposal-time {
  display: block;
  margin-top: 5px;
  text-align: right;
  font-size: 10px;
  color: var(--muted);
}

.proposal-item p {
  margin: 7px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: #475569;
}

.proposal-empty {
  padding: 18px;
  border: 1px dashed var(--border);
  border-radius: 10px;
  text-align: center;
  font-size: 11.5px;
  color: var(--muted);
}

.dialog-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex: none;
  padding: 12px 18px;
  border-top: 1px dashed var(--border);
}

.submit-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: auto;
  font-size: 11px;
  color: #0f9d6e;
}

.ghost-btn {
  height: 32px;
  padding: 0 14px;
  border: 1px solid #d5e1fa;
  border-radius: 9px;
  background: #fff;
  color: var(--primary-dark);
  font-size: 12.5px;
  cursor: pointer;
}

.ghost-btn:hover {
  background: var(--primary-tint);
}

.ghost-btn.danger {
  border-color: #fecaca;
  color: #b91c1c;
}

.ghost-btn.danger:hover {
  background: #fef2f2;
}

.confirm-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  background: rgba(15, 23, 42, 0.35);
}

.confirm-dialog {
  width: min(400px, calc(100vw - 32px));
  padding: 22px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.25);
  text-align: center;
}

.confirm-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  margin: 0 auto 12px;
  border-radius: 12px;
  background: #fff3e0;
  color: #b45309;
}

.confirm-dialog h3 {
  margin: 0;
  font-size: 16px;
  color: var(--text-strong);
}

.confirm-dialog p {
  margin: 10px 0 20px;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--muted);
}

.confirm-actions {
  display: flex;
  justify-content: center;
  gap: 8px;
}

@media (max-width: 1100px) {
  .import-body {
    grid-template-columns: 176px minmax(0, 1fr);
    padding: 12px;
    gap: 10px;
  }

  .tips-inline {
    flex-basis: 100%;
    order: 3;
  }

  .content-panel.review-mode { grid-template-columns: minmax(0, 1fr) 232px; column-gap: 12px; }
}

@media (max-width: 860px) {
  .import-body {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }

  .chapter-panel,
  .content-panel {
    min-height: 220px;
  }

  .content-panel.review-mode { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto auto auto; row-gap: 12px; }
  .content-panel.review-mode .content-head { grid-column: 1; grid-row: 1; }
  .content-panel.review-mode .content-scroll { grid-column: 1; grid-row: 2; }
  .content-panel.review-mode .content-foot { grid-column: 1; grid-row: 3; }
  .content-panel.review-mode .review-panel {
    grid-column: 1; grid-row: 4;
    overflow: visible; padding: 12px 0 0;
    border-left: 0; border-top: 1px dashed var(--border);
  }
}
</style>
