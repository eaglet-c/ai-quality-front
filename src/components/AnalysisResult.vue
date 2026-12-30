<script setup>
import { computed, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import ScoreDetailDialog from './ScoreDetailDialog.vue'
import { getSelectedChapterCount } from '../api/requirements'

const props = defineProps({
  step: { type: Object, required: true },
  // 与需求分析阶段共享的需求对象（由 AgentWorkspace 传入）
  requirement: { type: Object, default: null }
})
const emit = defineEmits(['next'])

const scoreOpen = ref(false)

// ===== 已确认章节数：需求分析阶段勾选确认并落库的章节（轻量计数接口） =====
const selectedCount = ref(null) // null = 加载中/失败 → 显示 '--'
let selectedCountSeq = 0
watch(
  () => props.requirement?.id,
  async (id) => {
    const seq = ++selectedCountSeq
    selectedCount.value = null
    if (id == null) return
    try {
      const res = await getSelectedChapterCount(id)
      if (seq !== selectedCountSeq || props.requirement?.id !== id) return
      selectedCount.value = typeof res?.count === 'number' ? res.count : null
    } catch {
      if (seq === selectedCountSeq) selectedCount.value = null
    }
  },
  { immediate: true }
)
const selectedCountValue = computed(() =>
  selectedCount.value == null ? '--' : `${selectedCount.value} 章`
)

// 真实评分数据来自 AI 打分；其余演示项保留并在无数据时显示占位
const scoreValue = computed(() => {
  const req = props.requirement
  if (!req) return '--'
  if (req.status === 'scoring') return '评分中'
  if (req.status === 'score_failed') return '打分失败'
  return req.total_score != null ? `${req.total_score} 分` : '--'
})

const scoreDesc = computed(() => {
  const detail = props.requirement?.score_detail
  if (detail?.verdict) return detail.verdict.slice(0, 60)
  if (props.requirement?.status === 'scoring') return 'AI 正在分析需求完整性…'
  if (props.requirement?.status === 'score_failed') return '打分失败，请重新导入文档后重试'
  return '导入需求文档后由 AI 自动完成完整性评分'
})

const groups = computed(() => [
  {
    title: '评估与度量',
    icon: 'dashboard',
    tone: 'blue',
    items: [
      { label: '需求完整性评分', value: scoreValue.value, tone: 'good', desc: scoreDesc.value },
      { label: '评分维度覆盖', value: detailCount.value, tone: 'info', desc: '完整性 / 业务逻辑 / 清晰度 / 可测试性 / 一致性 / 可实现性 / 证据可追溯性 / AI 专项' },
      { label: '评分模型', value: modelName.value, tone: 'info', desc: '在线 deepseek-v4-flash · Likert 1–5 锚点 · 维度加权 · 3 轮取最低分' }
    ]
  },
  {
    title: '需求结构化',
    icon: 'list',
    tone: 'cyan',
    items: [
      { label: '章节结构', value: chapterCount.value, tone: 'info', desc: 'AI 解析需求文档生成的目录大纲' },
      { label: '章节节点', value: nodeCount.value, tone: 'info', desc: '含 H2 章节、H3 小节与 H4 子节' },
      { label: '已确认章节', value: selectedCountValue.value, tone: 'info', desc: '需求分析阶段勾选确认并已存储的章节（供测试点分析）' }
    ]
  },
  {
    title: '缺口与建议',
    icon: 'sparkles',
    tone: 'amber',
    items: [
      { label: '改进建议', value: suggestionCount.value, tone: 'info', desc: suggestionPreview.value },
      { label: '评分不足维度', value: weakCount.value, tone: weakCount.value ? 'danger' : 'good', desc: weakDims.value },
      { label: '证据核验', value: evidenceVerified.value, tone: 'info', desc: '评分证据与原文的锚点核验情况' }
    ]
  },
  {
    title: '交付与追溯',
    icon: 'file',
    tone: 'violet',
    items: [
      { label: '文档归档', value: archiveStatus.value, tone: 'info', desc: '原始文档与解析结果已归档，可重新导入或删除' },
      { label: '评分记录', value: scoreTime.value, tone: 'info', desc: 'AI 连续打分 3 轮取最低总分保留' }
    ]
  }
])

const detailCount = computed(() => {
  const n = props.requirement?.score_detail?.dimensions?.length
  return n ? `${n} 维` : '--'
})
const modelName = computed(() => props.requirement?.score_detail?.model || '--')
const chapterCount = computed(() => {
  const n = props.requirement?.chapter_count
  return n != null ? `${n} 章` : '--'
})
const nodeCount = computed(() => {
  const n = props.requirement?.node_count
  return n != null ? `${n} 个` : '--'
})
const suggestionCount = computed(() => {
  const n = props.requirement?.score_detail?.suggestions?.length
  return n != null ? `${n} 条` : '--'
})
const suggestionPreview = computed(() => {
  const s = props.requirement?.score_detail?.suggestions
  return s?.length ? s.slice(0, 2).join('；') : '导入需求文档后由 AI 生成改进建议'
})
const weakCount = computed(() => {
  const dims = props.requirement?.score_detail?.dimensions || []
  const weak = dims.filter((d) => d.score <= 2)
  return weak.length ? `${weak.length} 个` : '0'
})
const weakDims = computed(() => {
  const dims = props.requirement?.score_detail?.dimensions || []
  const weak = dims.filter((d) => d.score <= 2).map((d) => d.name)
  return weak.length ? `得分 ≤2 的维度：${weak.join('、')}` : '各维度得分均 ≥3'
})
const evidenceVerified = computed(() => {
  const dims = props.requirement?.score_detail?.dimensions || []
  const all = dims.flatMap((d) => d.evidence || [])
  if (!all.length) return '--'
  const ok = all.filter((e) => e.verified).length
  return `${ok}/${all.length} 条已核验`
})
const archiveStatus = computed(() => (props.requirement ? `「${props.requirement.source_filename}」已归档` : '未导入文档'))
const scoreTime = computed(() => {
  const t = props.requirement?.score_detail?.scored_at
  return t ? new Date(t).toLocaleString() : '--'
})

const summary = computed(() => [
  { value: scoreValue.value.replace(' 分', ''), label: '完整性评分' },
  { value: chapterCount.value, label: '章节' },
  { value: detailCount.value, label: '评分维度' },
  { value: suggestionCount.value, label: '改进建议' }
])
</script>

<template>
  <section class="analysis-card">
    <header class="analysis-head">
      <div class="head-left">
        <span class="head-icon"><AppIcon name="dashboard" :size="18" /></span>
        <div>
          <h2>需求分析结果</h2>
          <p>AI 已完成「{{ step.title }}」的多维度分析</p>
        </div>
      </div>
      <div class="head-actions">
        <span v-if="requirement?.status === 'scoring'" class="scoring-pill">评分中…</span>
        <button
          v-if="requirement"
          class="score-detail-btn"
          @click="scoreOpen = true"
        >
          查看打分详情
        </button>
        <span class="done-pill"><AppIcon name="check" :size="13" />分析完成</span>
      </div>
    </header>

    <div class="summary-strip">
      <div v-for="item in summary" :key="item.label" class="summary-item">
        <strong>{{ item.value }}</strong>
        <span>{{ item.label }}</span>
      </div>
    </div>

    <div class="result-grid">
      <section v-for="group in groups" :key="group.title" class="result-card" :class="group.tone">
        <header class="group-head">
          <span class="group-icon"><AppIcon :name="group.icon" :size="16" /></span>
          <h3>{{ group.title }}</h3>
          <small>{{ group.items.length }} 项</small>
        </header>
        <div class="group-items">
          <div v-for="item in group.items" :key="item.label" class="result-item">
            <div class="item-top">
              <span class="item-label">{{ item.label }}</span>
              <span class="item-value" :class="item.tone">{{ item.value }}</span>
            </div>
            <p class="item-desc">{{ item.desc }}</p>
          </div>
        </div>
      </section>
    </div>

    <footer class="analysis-foot">
      <span class="foot-note"><AppIcon name="clock" :size="13" />分析结果将作为后续评审与测试点生成的输入</span>
      <button class="next-btn" @click="emit('next')">确定</button>
    </footer>

    <ScoreDetailDialog
      :open="scoreOpen"
      :requirement="requirement"
      @close="scoreOpen = false"
    />
  </section>
</template>

<style scoped>
.analysis-card {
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

.analysis-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  padding: 11px 18px;
  border-bottom: 1px solid var(--border);
}

.head-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.head-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 9px;
  background: var(--primary-light);
  color: var(--primary);
}

.head-left h2 {
  margin: 0;
  font-size: 14px;
  color: var(--text-strong);
}

.head-left p {
  margin: 2px 0 0;
  font-size: 10.5px;
  color: var(--muted);
}

.done-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 5px 10px;
  border-radius: 999px;
  background: #e7f8f0;
  color: #0f9d6e;
  font-size: 11px;
  font-weight: 600;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.scoring-pill {
  padding: 5px 10px;
  border-radius: 999px;
  background: #fff3e0;
  color: #b45309;
  font-size: 11px;
  font-weight: 600;
}

.score-detail-btn {
  padding: 5px 12px;
  border: 1px solid #c9d9fb;
  border-radius: 999px;
  background: var(--primary-tint);
  color: var(--primary-dark);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.score-detail-btn:hover {
  border-color: var(--primary);
  background: var(--primary-light);
}

.summary-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  flex: none;
  padding: 10px 18px 0;
}

.summary-item {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 7px;
  padding: 8px;
  border: 1px solid #dbe7ff;
  border-radius: 10px;
  background: var(--primary-tint);
}

.summary-item strong {
  font-size: 17px;
  color: var(--primary-dark);
}

.summary-item span {
  font-size: 11px;
  color: var(--muted);
}

.result-grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-content: start;
  padding: 12px 18px;
}

.result-card {
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: #fff;
}

.group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 9px;
  border-bottom: 1px dashed var(--border);
}

.group-icon {
  display: grid;
  place-items: center;
  width: 27px;
  height: 27px;
  flex: none;
  border-radius: 8px;
  background: #e9f1ff;
  color: var(--primary);
}

.result-card.cyan .group-icon {
  background: #e5f7f8;
  color: #0e9aa7;
}

.result-card.amber .group-icon {
  background: #fff4e2;
  color: #d97706;
}

.result-card.violet .group-icon {
  background: #f1eaff;
  color: #7c3aed;
}

.group-head h3 {
  margin: 0;
  font-size: 13px;
  color: var(--text-strong);
}

.group-head small {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--muted);
}

.result-item {
  padding: 9px 0 8px;
}

.result-item + .result-item {
  border-top: 1px dashed #edf1fa;
}

.item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.item-label {
  font-size: 12px;
  font-weight: 600;
  color: #334155;
}

.item-value {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
}

.item-value.good {
  background: #e7f8f0;
  color: #0f9d6e;
}

.item-value.info {
  background: var(--primary-light);
  color: var(--primary-dark);
}

.item-value.warn {
  background: #fff3e0;
  color: #b45309;
}

.item-value.danger {
  background: #fee9e7;
  color: #c2410c;
}

.item-desc {
  margin: 4px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

.analysis-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  padding: 10px 18px 13px;
  border-top: 1px dashed var(--border);
}

.foot-note {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  color: var(--muted);
}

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
}

.next-btn:hover {
  background: var(--primary-dark);
}

@media (max-width: 900px) {
  .result-grid {
    grid-template-columns: 1fr;
  }

  .summary-strip {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
