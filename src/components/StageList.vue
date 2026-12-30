<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  steps: { type: Array, required: true },
  active: { type: Number, required: true },
  visited: { type: Array, required: true }
})

const emit = defineEmits(['select'])
</script>

<template>
  <section class="stage-panel">
    <header class="stage-head">
      <span class="stage-head-icon"><AppIcon name="list" :size="17" /></span>
      <div>
        <h2>工作进度</h2>
        <p>共 {{ steps.length }} 个环节</p>
      </div>
    </header>

    <div class="stage-scroll">
      <button
        v-for="step in steps"
        :key="step.id"
        class="stage-item"
        :class="{ active: active === step.id, done: visited.includes(step.id) && active !== step.id }"
        @click="emit('select', step.id)"
      >
        <span class="stage-number">{{ step.id }}</span>
        <span class="stage-name">{{ step.title }}</span>
        <span v-if="visited.includes(step.id)" class="stage-check"><AppIcon name="check" :size="12" /></span>
        <span v-else class="stage-arrow"><AppIcon name="chevron-right" :size="14" /></span>
      </button>
    </div>

    <div class="stage-foot">
      <AppIcon name="clock" :size="14" />
      点击任一阶段切换工作台
    </div>
  </section>
</template>

<style scoped>
.stage-panel {
  /* 宽度由 244px 缩短 20%（v1.8.3），内边距与文字随之收敛 */
  width: 195px;
  flex: none;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 16px 12px;
  /* 外层 .agent-layout 已是统一卡片，本列与右侧仅以一条间隔线分层 */
  border-right: 1px solid var(--border);
}

.stage-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 2px 14px;
  border-bottom: 1px dashed var(--border);
}

.stage-head-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: var(--primary-light);
  color: var(--primary);
}

.stage-head h2 {
  margin: 0;
  font-size: 14px;
  color: var(--text-strong);
}

.stage-head p {
  margin: 2px 0 0;
  font-size: 10.5px;
  color: var(--muted);
}

.stage-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 2px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stage-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: #eef4ff;
  color: #334155;
  text-align: left;
  transition: all 0.2s ease;
}

.stage-item:hover {
  background: #e3ecff;
  transform: translateX(2px);
}

.stage-item.active {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
  font-weight: 700;
  box-shadow: 0 8px 18px rgba(37, 99, 235, 0.28);
}

.stage-item.done {
  background: #f1f7ff;
}

.stage-number {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  flex: none;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}

.stage-item.active .stage-number {
  background: rgba(255, 255, 255, 0.22);
}

.stage-item.done .stage-number {
  background: #d8e7ff;
  color: var(--primary-dark);
}

.stage-name {
  flex: 1;
  font-size: 12px;
  line-height: 1.4;
}

.stage-check {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: 5px;
  background: var(--green);
  color: #fff;
}

.stage-arrow {
  color: #93b4f5;
}

.stage-item.active .stage-arrow {
  color: rgba(255, 255, 255, 0.8);
}

.stage-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 2px 0;
  border-top: 1px dashed var(--border);
  font-size: 10.5px;
  color: var(--muted);
}

@media (max-width: 1100px) {
  .stage-panel {
    width: 168px;
  }
}

@media (max-width: 760px) {
  .stage-panel {
    width: 100%;
    /* 窄屏下工作区改为纵向堆叠，间隔线随之改为底部分隔 */
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }

  .stage-scroll {
    flex-direction: row;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .stage-item {
    min-width: 160px;
  }
}
</style>
