<script setup>
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'

defineProps({
  items: { type: Array, required: true },
  active: { type: String, required: true },
  open: { type: Boolean, default: false }
})

const emit = defineEmits(['select'])

const collapsed = ref(false)

function toggleCollapse() {
  collapsed.value = !collapsed.value
}
</script>

<template>
  <aside class="side-nav" :class="{ open, collapsed }">
    <div class="nav-head">
      <span class="nav-label">工作空间</span>
      <button
        class="collapse-btn"
        :title="collapsed ? '展开侧栏' : '收缩侧栏'"
        :aria-label="collapsed ? '展开侧栏' : '收缩侧栏'"
        @click="toggleCollapse"
      >
        <AppIcon :name="collapsed ? 'chevron-right' : 'chevron-left'" :size="16" />
      </button>
    </div>
    <nav class="nav-list">
      <button
        v-for="item in items"
        :key="item.key"
        class="nav-item"
        :class="{ active: active === item.key }"
        @click="emit('select', item.key)"
      >
        <span class="nav-icon"><AppIcon :name="item.icon" :size="19" /></span>
        <span class="nav-text">{{ item.label }}</span>
        <span v-if="active === item.key" class="nav-dot"></span>
      </button>
    </nav>

    <div class="nav-bottom">
      <div class="nav-tip-icon"><AppIcon name="sparkles" :size="17" /></div>
      <div class="nav-bottom-text">
        <strong>智能助手已就绪</strong>
        <span>随时为你解答质量问题</span>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.side-nav {
  width: 212px;
  flex: none;
  display: flex;
  flex-direction: column;
  padding: 22px 14px 18px;
  background: var(--card-bg);
  border-right: 1px solid var(--border);
  transition: width 0.25s ease, padding 0.25s ease;
}

.nav-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 26px;
  padding: 0 2px 14px 12px;
}

.nav-label {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: #94a3b8;
  white-space: nowrap;
}

.collapse-btn {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  flex: none;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: #fff;
  color: var(--muted);
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}

.collapse-btn:hover {
  border-color: var(--primary);
  background: var(--primary-tint);
  color: var(--primary);
}

/* ===== 收缩态 ===== */
.side-nav.collapsed {
  width: 68px;
  padding: 22px 10px 18px;
}

.side-nav.collapsed .nav-head {
  justify-content: center;
  padding: 0 0 14px;
}

.side-nav.collapsed .nav-label,
.side-nav.collapsed .nav-text,
.side-nav.collapsed .nav-dot,
.side-nav.collapsed .nav-bottom-text {
  display: none;
}

.side-nav.collapsed .nav-item {
  justify-content: center;
  padding: 12px 0;
}

.side-nav.collapsed .nav-item:hover {
  transform: none;
}

.side-nav.collapsed .nav-bottom {
  justify-content: center;
  padding: 12px 0;
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--muted);
  text-align: left;
  transition: background 0.2s, color 0.2s, transform 0.2s;
}

.nav-item:hover {
  background: var(--primary-tint);
  color: var(--primary-dark);
  transform: translateX(2px);
}

.nav-item.active {
  background: var(--primary-light);
  color: var(--primary-dark);
  font-weight: 700;
}

.nav-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  background: #eef3ff;
  color: var(--primary);
}

.nav-item.active .nav-icon {
  background: var(--primary);
  color: #fff;
  box-shadow: 0 4px 10px rgba(37, 99, 235, 0.28);
}

.nav-text {
  font-size: 14px;
  white-space: nowrap;
}

.nav-dot {
  margin-left: auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--primary);
}

.nav-bottom {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 12px;
  border-radius: var(--radius-md);
  background: linear-gradient(135deg, #f2f7ff, #eaf1ff);
  border: 1px dashed #c9d9fb;
}

.nav-tip-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 10px;
  background: #fff;
  color: var(--primary);
  box-shadow: var(--shadow-sm);
}

.nav-bottom strong,
.nav-bottom span {
  display: block;
}

.nav-bottom strong {
  font-size: 12px;
  color: var(--text-strong);
}

.nav-bottom span {
  margin-top: 2px;
  font-size: 11px;
  color: var(--muted);
}

@media (max-width: 900px) {
  .side-nav {
    position: fixed;
    z-index: 30;
    top: 68px;
    bottom: 0;
    left: 0;
    transform: translateX(-100%);
    transition: transform 0.25s ease;
    box-shadow: var(--shadow);
  }

  .side-nav.open {
    transform: translateX(0);
  }
}
</style>
