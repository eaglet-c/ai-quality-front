<script setup>
import { computed, onMounted, ref } from 'vue'
import AppIcon from './components/AppIcon.vue'
import SideNav from './components/SideNav.vue'
import StageList from './components/StageList.vue'
import AgentWorkspace from './components/AgentWorkspace.vue'
import LoginView from './components/LoginView.vue'
import { menuItems, workSteps } from './data/workflow'
import { clearSession, fetchMe, getToken, saveSession, syncUser } from './api/auth'

const activeMenu = ref('agent')
const activeStep = ref(1)
const visitedSteps = ref([1])
const sidebarOpen = ref(false)
const loggedIn = ref(false)
const currentUser = ref('')

const currentMenu = computed(() => menuItems.find((item) => item.key === activeMenu.value) || menuItems[1])
const currentStep = computed(() => workSteps.find((step) => step.id === activeStep.value) || workSteps[0])

const today = computed(() => {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}年${month}月${day}日`
})

function selectMenu(key) {
  activeMenu.value = key
  sidebarOpen.value = false
}

function selectStep(id) {
  activeStep.value = id
  if (!visitedSteps.value.includes(id)) {
    visitedSteps.value = [...visitedSteps.value, id]
  }
}

function handleLogin(payload) {
  // 用刚签发的 token 拉取真实用户信息（含头像位/昵称所需的完整字段）
  fetchMe(payload.token)
    .then((user) => {
      saveSession(payload.token, user, payload.remember)
      currentUser.value = user.username
      loggedIn.value = true
    })
    .catch(() => {
      // token 刚签发，理论上不会失败；降级使用表单用户名
      saveSession(payload.token, { username: payload.username }, payload.remember)
      currentUser.value = payload.username
      loggedIn.value = true
    })
}

function handleLogout() {
  clearSession()
  loggedIn.value = false
  currentUser.value = ''
  sidebarOpen.value = false
}

onMounted(() => {
  // 刷新页面后凭已有 token 恢复会话；token 失效则清空并回到登录页
  const token = getToken()
  if (!token) return
  fetchMe(token)
    .then((user) => {
      syncUser(user) // 回写 aq_user，保证 getUser() 在任意恢复场景都读到最新用户信息
      currentUser.value = user.username
      loggedIn.value = true
    })
    .catch(() => clearSession())
})
</script>

<template>
  <LoginView v-if="!loggedIn" @success="handleLogin" />

  <div v-else class="app-shell">
    <header class="app-header">
      <button class="mobile-menu" aria-label="展开菜单" @click="sidebarOpen = !sidebarOpen">
        <AppIcon name="menu" :size="20" />
      </button>
      <div class="brand">
        <span class="brand-mark"><AppIcon name="check" :size="20" /></span>
        <span class="brand-text">
          <strong>AI 质量管理平台</strong>
          <small>AI QUALITY MANAGEMENT</small>
        </span>
        <span class="version-tag">v1.20</span>
      </div>
      <div class="header-meta">
        <span class="meta-date"><AppIcon name="calendar" :size="16" />{{ today }}</span>
        <span class="meta-divider"></span>
        <span class="meta-user"><span class="avatar">{{ currentUser.slice(0, 1).toUpperCase() }}</span>用户：{{ currentUser }}</span>
        <button class="logout-btn" title="退出登录" @click="handleLogout">
          <AppIcon name="logout" :size="16" />退出
        </button>
      </div>
    </header>

    <div class="app-body">
      <SideNav :items="menuItems" :active="activeMenu" :open="sidebarOpen" @select="selectMenu" />

      <main class="main-area">
        <div class="breadcrumb-bar">
          <div class="breadcrumb">
            <span class="crumb-label">导航：</span>
            <span>菜单</span>
            <AppIcon name="chevron-right" :size="14" />
            <strong>{{ currentMenu.crumb }}</strong>
          </div>
          <span class="workspace-tag"><AppIcon name="sparkles" :size="14" />智能驱动 · 全程可追溯</span>
        </div>

        <div v-if="activeMenu === 'agent'" class="agent-layout">
          <StageList
            :steps="workSteps"
            :active="activeStep"
            :visited="visitedSteps"
            @select="selectStep"
          />
          <AgentWorkspace :key="activeStep" :step="currentStep" />
        </div>

        <div v-else class="module-placeholder">
          <div class="placeholder-icon"><AppIcon :name="currentMenu.icon" :size="34" /></div>
          <h2>{{ currentMenu.label }}</h2>
          <p>该模块正在建设中，敬请期待。</p>
          <button class="primary-btn" @click="selectMenu('agent')">返回质量 Agent</button>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 100vh;
  overflow: hidden;
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 68px;
  flex: none;
  padding: 0 26px;
  background: linear-gradient(100deg, #244fdf 0%, #2563eb 52%, #4a86f7 100%);
  color: #fff;
  box-shadow: 0 6px 20px rgba(37, 99, 235, 0.24);
  z-index: 40;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.35);
}

.brand-text strong,
.brand-text small {
  display: block;
}

.brand-text strong {
  font-size: 17px;
  letter-spacing: 0.02em;
}

.brand-text small {
  margin-top: 2px;
  font-size: 9px;
  letter-spacing: 0.16em;
  opacity: 0.7;
}

.version-tag {
  margin-left: 4px;
  padding: 3px 8px;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.header-meta {
  display: flex;
  align-items: center;
  gap: 18px;
  font-size: 13px;
}

.meta-date,
.meta-user {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.meta-divider {
  width: 1px;
  height: 18px;
  background: rgba(255, 255, 255, 0.3);
}

.avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #fff;
  color: var(--primary);
  font-size: 12px;
  font-weight: 700;
}

.logout-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.45);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 12px;
  transition: background 0.15s;
}

.logout-btn:hover {
  background: rgba(255, 255, 255, 0.24);
}

.mobile-menu {
  display: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 9px;
  background: transparent;
  color: #fff;
}

.app-body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.main-area {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 16px 18px 18px;
  overflow: hidden;
}

.breadcrumb-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  padding: 0 2px 16px;
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  color: var(--muted);
}

.breadcrumb .crumb-label {
  color: var(--muted);
}

.breadcrumb strong {
  color: var(--primary-dark);
}

.workspace-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  background: #fff;
  border: 1px solid var(--border);
  color: var(--primary);
  font-size: 12px;
  box-shadow: var(--shadow-sm);
}

.agent-layout {
  flex: 1;
  min-height: 0;
  display: flex;
  /* 统一卡片：工作进度列与右侧工作区不再断开，仅以间隔线分层 */
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  overflow: hidden;
}

.module-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.placeholder-icon {
  display: grid;
  place-items: center;
  width: 76px;
  height: 76px;
  border-radius: 22px;
  background: var(--primary-light);
  color: var(--primary);
}

.module-placeholder h2 {
  margin: 4px 0 0;
  font-size: 20px;
  color: var(--text-strong);
}

.module-placeholder p {
  margin: 0;
  color: var(--muted);
}

.primary-btn {
  margin-top: 8px;
  padding: 10px 20px;
  border: 0;
  border-radius: 11px;
  background: var(--primary);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 6px 14px rgba(37, 99, 235, 0.28);
}

@media (max-width: 900px) {
  .mobile-menu {
    display: flex;
  }

  .app-header {
    padding: 0 16px;
  }

  .main-area {
    padding: 16px;
  }
}

@media (max-width: 640px) {
  .meta-date,
  .meta-divider,
  .workspace-tag {
    display: none;
  }

  .brand-text strong {
    font-size: 15px;
  }

  .agent-layout {
    flex-direction: column;
    overflow-y: auto;
  }

  .main-area {
    overflow-y: auto;
  }
}
</style>
