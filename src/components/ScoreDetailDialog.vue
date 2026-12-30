<script setup>
import { computed } from 'vue'

/**
 * 完整性评分详情弹窗：总分/等级/公式 + 8 维度明细（权重、得分、锚点、评语、证据、建议）。
 * requirement: { status, total_score, score_detail, score_error }
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  requirement: { type: Object, default: null }
})

const emit = defineEmits(['close'])

const detail = computed(() => props.requirement?.score_detail || null)
const dimensions = computed(() => detail.value?.dimensions || [])
const weightedSum = computed(
  () => dimensions.value.reduce((s, d) => s + d.score * d.weight, 0)
)
const total = computed(
  () => props.requirement?.total_score ?? detail.value?.total_score ?? null
)

function closeOnMask(event) {
  if (event.target === event.currentTarget) emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="score-mask" @mousedown.self="closeOnMask">
      <div class="score-dialog">
        <header class="dialog-head">
          <h3>需求完整性评分详情</h3>
          <button class="close-btn" title="关闭" @click="emit('close')">×</button>
        </header>

        <!-- 打分中 / 失败态 -->
        <div v-if="!detail" class="dialog-state">
          <template v-if="requirement?.status === 'scoring'">
            <p class="state-title">AI 打分中…</p>
            <p class="state-desc">正在用在线模型 deepseek-v4-flash 进行 3 轮完整性分析并取最低总分，通常需要 3–10 分钟。</p>
          </template>
          <template v-else>
            <p class="state-title danger">打分失败</p>
            <p class="state-desc">{{ requirement?.score_error || '未知错误' }}</p>
            <p class="state-desc">如需重新评分，请关闭弹窗后在页面使用「重新导入」</p>
          </template>
        </div>

        <template v-else>
          <!-- 总分概览 -->
          <div class="score-overview">
            <div class="score-ring" :class="`grade-${detail.grade}`">
              <strong>{{ total }}</strong>
              <span>分</span>
            </div>
            <div class="overview-info">
              <p class="grade-line">
                等级：<b>{{ detail.grade }}</b>
                <span class="formula">总分 = round(Σ(得分 × 权重) / 5) = round({{ weightedSum }} / 5)</span>
              </p>
              <p class="meta-line">
                {{ requirement?.name || '需求文档' }} ·
                {{ detail.model }} ·
                {{ detail.input_chars?.toLocaleString() }} 字符
                <span v-if="detail.truncated" class="warn-text">（超出上限已截断）</span>
              </p>
              <p v-if="detail.verdict" class="verdict">{{ detail.verdict }}</p>
            </div>
          </div>

          <!-- 8 维度明细表 -->
          <div class="dim-table-wrap">
            <table class="dim-table">
              <thead>
                <tr>
                  <th>维度</th>
                  <th>权重</th>
                  <th>得分</th>
                  <th>等级</th>
                  <th>评语与建议</th>
                  <th>证据</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="d in dimensions" :key="d.key">
                  <td class="dim-name">{{ d.name }}</td>
                  <td class="dim-weight">{{ d.weight }}%</td>
                  <td class="dim-score" :class="{ low: d.score <= 2 }">
                    {{ d.score }}
                    <small>/5</small>
                  </td>
                  <td class="dim-level">{{ d.level }}</td>
                  <td class="dim-comment">
                    <p>{{ d.comment }}</p>
                    <ul v-if="d.suggestions?.length">
                      <li v-for="s in d.suggestions" :key="s">{{ s }}</li>
                    </ul>
                  </td>
                  <td class="dim-evidence">
                    <template v-if="d.evidence?.length">
                      <div v-for="e in d.evidence" :key="e.text" class="ev-item">
                        <span :class="e.verified ? 'ev-ok' : 'ev-warn'">{{ e.verified ? '✓' : '?' }}</span>
                        {{ e.text }}
                      </div>
                    </template>
                    <span v-else class="ev-none">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 亮点与全局建议 -->
          <div v-if="detail.highlights?.length || detail.suggestions?.length" class="dialog-extra">
            <div v-if="detail.highlights?.length" class="extra-block">
              <p class="extra-title">亮点</p>
              <ul>
                <li v-for="h in detail.highlights" :key="h">{{ h }}</li>
              </ul>
            </div>
            <div v-if="detail.suggestions?.length" class="extra-block">
              <p class="extra-title">改进建议</p>
              <ul>
                <li v-for="s in detail.suggestions" :key="s">{{ s }}</li>
              </ul>
            </div>
          </div>
        </template>

        <footer class="dialog-foot">
          <span class="foot-note">评分依据：8 维度 · Likert 1–5 分锚点 · 维度加权 · 3 轮打分取最低总分</span>
          <div class="foot-actions">
            <button class="primary-btn" @click="emit('close')">关闭</button>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.score-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.45);
}

.score-dialog {
  width: min(860px, 100%);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: var(--radius-lg);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.3);
  overflow: hidden;
}

.dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 22px;
  border-bottom: 1px solid var(--border);
}

.dialog-head h3 {
  margin: 0;
  font-size: 16px;
  color: var(--text-strong);
}

.close-btn {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.close-btn:hover {
  background: var(--primary-tint);
  color: var(--primary-dark);
}

.dialog-state {
  padding: 40px 24px;
  text-align: center;
}

.state-title {
  margin: 0 0 10px;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-strong);
}

.state-title.danger {
  color: #dc2626;
}

.state-desc {
  margin: 0 auto 18px;
  max-width: 420px;
  font-size: 13px;
  color: var(--muted);
  line-height: 1.7;
}

.score-overview {
  display: flex;
  gap: 20px;
  padding: 20px 22px;
  background: linear-gradient(100deg, #f6f9ff, #eef3ff);
  border-bottom: 1px dashed var(--border);
}

.score-ring {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  width: 92px;
  height: 92px;
  flex: none;
  border-radius: 50%;
  background: #fff;
  border: 6px solid var(--primary);
  box-shadow: var(--shadow-sm);
}

.score-ring strong {
  font-size: 30px;
  color: var(--primary-dark);
}

.score-ring span {
  font-size: 13px;
  color: var(--muted);
}

.overview-info {
  flex: 1;
  min-width: 0;
}

.grade-line {
  margin: 0 0 6px;
  font-size: 14px;
  color: var(--text);
}

.grade-line b {
  color: var(--primary-dark);
}

.formula {
  margin-left: 10px;
  font-size: 11.5px;
  color: var(--muted);
}

.meta-line {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--muted);
}

.warn-text {
  color: #b45309;
}

.verdict {
  margin: 0;
  font-size: 12.5px;
  color: #475569;
  line-height: 1.65;
  max-height: 72px;
  overflow-y: auto;
}

.dim-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px 22px;
}

.dim-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.dim-table th,
.dim-table td {
  padding: 8px 10px;
  border: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.dim-table th {
  position: sticky;
  top: 0;
  background: var(--primary-tint);
  color: var(--text-strong);
  white-space: nowrap;
}

.dim-name {
  font-weight: 600;
  color: var(--text-strong);
  white-space: nowrap;
}

.dim-weight {
  color: var(--muted);
  white-space: nowrap;
}

.dim-score {
  font-size: 16px;
  font-weight: 700;
  color: var(--primary-dark);
  white-space: nowrap;
}

.dim-score.low {
  color: #dc2626;
}

.dim-score small {
  font-size: 11px;
  font-weight: 400;
  color: var(--muted);
}

.dim-level {
  color: #b45309;
  white-space: nowrap;
}

.dim-comment p {
  margin: 0 0 6px;
  color: #475569;
  line-height: 1.6;
}

.dim-comment ul,
.extra-block ul {
  margin: 4px 0 0;
  padding-left: 16px;
}

.dim-comment li,
.extra-block li {
  margin: 2px 0;
  color: var(--muted);
  line-height: 1.55;
}

.dim-evidence {
  min-width: 180px;
}

.ev-item {
  display: flex;
  gap: 5px;
  margin: 2px 0;
  color: #475569;
  font-size: 11.5px;
  line-height: 1.5;
  word-break: break-all;
}

.ev-ok {
  color: #16a34a;
}

.ev-warn {
  color: #b45309;
}

.ev-none {
  color: #cbd5e1;
}

.dialog-extra {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  padding: 0 22px 16px;
}

.extra-block {
  padding: 12px 14px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  background: #fbfcff;
}

.extra-title {
  margin: 0 0 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-strong);
}

.dialog-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 22px;
  border-top: 1px solid var(--border);
  background: #fbfcff;
}

.foot-note {
  font-size: 11.5px;
  color: var(--muted);
}

.foot-actions {
  display: flex;
  gap: 10px;
  flex: none;
}

.primary-btn {
  padding: 8px 18px;
  border: 0;
  border-radius: 10px;
  background: var(--primary);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.primary-btn:hover {
  background: var(--primary-dark);
}

.ghost-btn {
  padding: 8px 18px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: #fff;
  color: var(--primary-dark);
  font-size: 13px;
  cursor: pointer;
}

.ghost-btn:hover {
  background: var(--primary-tint);
}

@media (max-width: 640px) {
  .score-mask {
    padding: 10px;
  }

  .score-overview {
    flex-direction: column;
    align-items: center;
  }

  .dialog-extra {
    grid-template-columns: 1fr;
  }

  .formula {
    display: block;
    margin: 4px 0 0;
  }
}
</style>
