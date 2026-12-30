<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import RequirementImport from './RequirementImport.vue'
import TestPointManage from './TestPointManage.vue'
import { getRequirement, getRequirementStatus } from '../api/requirements'

const props = defineProps({
  step: { type: Object, required: true }
})

const activeStage = ref(0)

// ===== 需求导入与打分状态（提升到本组件，避免切换 flowStage 后丢失） =====
const requirement = ref(null)
const pollTimer = ref(null)
const pollAttempts = ref(0)
const POLL_INTERVAL = 3000
const POLL_MAX_ATTEMPTS = 200 // 约 10 分钟（3 轮 AI 打分耗时约为单轮 3 倍）

function stopPolling() {
  if (pollTimer.value) {
    clearTimeout(pollTimer.value)
    pollTimer.value = null
  }
}

async function refreshRequirement(id) {
  try {
    const fresh = await getRequirement(id)
    const prev = requirement.value
    // 轮询完成会整对象替换：同一需求保留导入时的版本命中标记，提示条不因刷新消失
    requirement.value =
      prev && prev.id === fresh.id && prev.cache_hit ? { ...fresh, cache_hit: true } : fresh
  } catch {
    /* 详情拉取失败时保持现有状态，由下一次轮询恢复 */
  }
}

async function pollOnce(id) {
  pollAttempts.value += 1
  if (pollAttempts.value > POLL_MAX_ATTEMPTS) {
    stopPolling()
    return
  }
  try {
    const status = await getRequirementStatus(id)
    if (status.status === 'scored' || status.status === 'score_failed') {
      await refreshRequirement(id)
      stopPolling()
      return
    }
  } catch {
    /* 网络抖动忽略，继续轮询 */
  }
  pollTimer.value = setTimeout(() => pollOnce(id), POLL_INTERVAL)
}

function startPolling(id) {
  stopPolling()
  pollAttempts.value = 0
  pollTimer.value = setTimeout(() => pollOnce(id), POLL_INTERVAL)
}

function handleImported(req) {
  // 新导入/版本命中返回非 scoring 时，清理上一次需求遗留的轮询定时器
  stopPolling()
  requirement.value = req
  if (req.status === 'scoring') startPolling(req.id)
  // 该迭代版本已会议评审过：直接展示「在线评审-需求会议评审」
  if (activeStage.value === 0 && req.reviewed) selectStage(1)
}

onBeforeUnmount(stopPolling)

function selectStage(index) {
  activeStage.value = index
}
</script>

<template>
  <div class="workspace">
    <section class="flow-card">
      <header class="card-head">
        <div class="head-left">
          <span class="head-icon"><AppIcon name="sparkles" :size="19" /></span>
          <div>
            <h2>{{ step.title }}</h2>
            <p>{{ step.desc }}</p>
          </div>
        </div>
        <div class="head-right">
          <span class="status-pill"><span class="status-dot"></span>进行中</span>
        </div>
      </header>
    </section>

    <!-- 第 2 步「AI测试点管理」：模块树导航 + 测试点维护（不展示需求分析/评审内容） -->
    <TestPointManage v-if="step.id === 2" :requirement="requirement" />

    <RequirementImport
      v-else-if="activeStage === 0"
      key="analysis"
      mode="analysis"
      :step="step"
      :requirement="requirement"
      @imported="handleImported"
      @next="selectStage(1)"
    />

    <RequirementImport
      v-else
      key="review"
      mode="review"
      :step="step"
      :requirement="requirement"
    />
  </div>
</template>

<style scoped>
.workspace {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* 外层 .agent-layout 已是统一卡片：流程区与下方工作区不再断开，仅以一条间隔线分层 */
.flow-card {
  padding: 12px 18px 10px;
  border-bottom: 1px solid var(--border);
}

/* 嵌入统一卡片内的子组件去掉各自的卡片外壳，保持整体紧凑 */
.workspace :deep(.import-card),
.workspace :deep(.analysis-card),
.workspace :deep(.testpoint-card) {
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.flow-card .card-head {
  padding-bottom: 8px;
}

.flow-card .head-left {
  gap: 9px;
}

.flow-card .head-icon {
  width: 30px;
  height: 30px;
  border-radius: 9px;
}

.flow-card .head-left h2 {
  font-size: 14px;
}

.flow-card .head-left p {
  margin-top: 1px;
  font-size: 10.5px;
}

.flow-card .status-pill {
  padding: 4px 9px;
  font-size: 11px;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 18px;
  border-bottom: 1px dashed var(--border);
}

.head-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.head-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  background: var(--primary-light);
  color: var(--primary);
}

.head-icon.chat {
  background: #e7f7f1;
  color: #12a87a;
}

.head-left h2 {
  margin: 0;
  font-size: 16px;
  color: var(--text-strong);
}

.head-left p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-pill,
.online-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary-dark);
  font-size: 12px;
  font-weight: 600;
}

.online-pill {
  background: #e9f9f2;
  color: #0f9d6e;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
}

.online-pill .status-dot {
  background: #16a34a;
  box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.15);
}

.head-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

@media (max-width: 760px) {
  .flow-card {
    padding: 16px;
  }
}
</style>
