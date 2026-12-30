<script setup>
import { computed, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { login } from '../api/auth'

const emit = defineEmits(['success'])

const username = ref('')
const password = ref('')
const captcha = ref('')
const remember = ref(true)
const loading = ref(false)
const errorMsg = ref('')
const showPassword = ref(false)

const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const captchaCode = ref('')
const captchaSeeds = ref([])

function randomChar() {
  return chars[Math.floor(Math.random() * chars.length)]
}

function refreshCaptcha(clearError = true) {
  captchaCode.value = Array.from({ length: 4 }, () => randomChar()).join('')
  captchaSeeds.value = Array.from({ length: 22 }, () => ({
    x: Math.floor(Math.random() * 120),
    y: Math.floor(Math.random() * 44),
    r: Math.floor(Math.random() * 10),
    o: (Math.random() * 0.35).toFixed(2)
  }))
  captcha.value = ''
  if (clearError) errorMsg.value = ''
}

const captchaDots = computed(() => captchaSeeds.value)

function handleLogin() {
  errorMsg.value = ''
  if (!username.value.trim()) {
    errorMsg.value = '请输入用户名'
    return
  }
  if (!password.value) {
    errorMsg.value = '请输入密码'
    return
  }
  if (!captcha.value.trim()) {
    errorMsg.value = '请输入验证码'
    return
  }
  if (captcha.value.trim().toUpperCase() !== captchaCode.value) {
    errorMsg.value = '验证码不正确，请重新输入'
    refreshCaptcha(false)
    return
  }
  loading.value = true
  login(username.value.trim(), password.value)
    .then((data) => {
      emit('success', {
        token: data.access_token,
        username: username.value.trim(),
        remember: remember.value
      })
    })
    .catch((err) => {
      if (err.message === 'Failed to fetch') {
        errorMsg.value = '无法连接服务器，请确认后端服务已启动'
      } else {
        errorMsg.value = err.message || '登录失败，请稍后重试'
      }
      refreshCaptcha(false)
    })
    .finally(() => {
      loading.value = false
    })
}

function fillDemo() {
  username.value = 'admin'
  password.value = 'admin123456'
  refreshCaptcha()
  errorMsg.value = ''
}

onMounted(refreshCaptcha)
</script>

<template>
  <div class="login-page">
    <div class="login-bg-shape shape-a"></div>
    <div class="login-bg-shape shape-b"></div>
    <div class="login-bg-shape shape-c"></div>

    <div class="login-card">
      <div class="login-brand">
        <span class="login-logo"><AppIcon name="check" :size="26" /></span>
        <div>
          <h1>AI 质量管理平台</h1>
          <p>AI QUALITY MANAGEMENT PLATFORM</p>
        </div>
      </div>

      <div class="login-intro">
        <h2>欢迎登录</h2>
        <p>登录后即可进入智能质量工作台</p>
      </div>

      <form class="login-form" @submit.prevent="handleLogin">
        <label class="form-field">
          <span class="field-name">用户名</span>
          <div class="input-wrap">
            <AppIcon name="user" :size="17" />
            <input v-model="username" type="text" autocomplete="username" placeholder="请输入用户名" />
          </div>
        </label>

        <label class="form-field">
          <span class="field-name">密码</span>
          <div class="input-wrap">
            <AppIcon name="lock" :size="17" />
            <input v-model="password" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" placeholder="请输入密码" />
            <button type="button" class="pwd-toggle" :title="showPassword ? '隐藏密码' : '显示密码'" @click="showPassword = !showPassword">
              <AppIcon :name="showPassword ? 'eye-off' : 'eye'" :size="17" />
            </button>
          </div>
        </label>

        <label class="form-field">
          <span class="field-name">动态验证码</span>
          <div class="captcha-row">
            <div class="input-wrap captcha-input">
              <AppIcon name="shield" :size="17" />
              <input v-model="captcha" type="text" maxlength="4" placeholder="请输入右侧验证码" @keyup.enter="handleLogin" />
            </div>
            <button type="button" class="captcha-box" title="点击刷新验证码" @click="refreshCaptcha">
              <svg viewBox="0 0 120 44" class="captcha-svg" aria-label="验证码">
                <defs>
                  <linearGradient id="captchaBg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#eaf2ff" />
                    <stop offset="100%" stop-color="#dbe8ff" />
                  </linearGradient>
                </defs>
                <rect width="120" height="44" rx="8" fill="url(#captchaBg)" />
                <circle
                  v-for="(dot, i) in captchaDots"
                  :key="i"
                  :cx="dot.x"
                  :cy="dot.y"
                  :r="dot.r % 3"
                  :fill="dot.r % 2 ? '#2563eb' : '#93c5fd'"
                  :opacity="dot.o"
                />
                <path
                  v-for="i in 2"
                  :key="'l' + i"
                  :d="`M0 ${8 + i * 16} L120 ${30 - i * 14}`"
                  stroke="#93c5fd"
                  stroke-width="1"
                  opacity="0.6"
                />
                <text
                  v-for="(ch, i) in captchaCode.split('')"
                  :key="'c' + i"
                  :x="16 + i * 26"
                  y="30"
                  class="captcha-char"
                  :transform="`rotate(${(i % 2 ? 1 : -1) * 8} ${16 + i * 26} 22)`"
                >{{ ch }}</text>
              </svg>
              <span class="captcha-refresh"><AppIcon name="refresh" :size="13" /></span>
            </button>
          </div>
        </label>

        <div class="login-options">
          <label class="remember">
            <input v-model="remember" type="checkbox" />
            <span>记住我</span>
          </label>
          <button type="button" class="demo-btn" @click="fillDemo">填入演示账号</button>
        </div>

        <div v-if="errorMsg" class="error-tip"><AppIcon name="close" :size="14" />{{ errorMsg }}</div>

        <button type="submit" class="login-btn" :disabled="loading">
          <AppIcon v-if="loading" name="refresh" :size="17" class="spin" />
          {{ loading ? '登录中…' : '登录' }}
        </button>
      </form>

      <div class="login-foot">
        <span><AppIcon name="sparkles" :size="13" />智能驱动 · 全程可追溯</span>
        <span class="version">v1.20</span>
      </div>
    </div>

    <div class="login-copyright">© 2026 AI 质量管理平台 · 内部系统，请使用授权账号登录</div>
  </div>
</template>

<style scoped>
.login-page {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 100vh;
  overflow: hidden;
  padding: 24px;
  background: linear-gradient(125deg, #1e40af 0%, #2563eb 45%, #5b9bff 100%);
}

.login-bg-shape {
  position: absolute;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  pointer-events: none;
}

.shape-a {
  width: 420px;
  height: 420px;
  top: -160px;
  left: -120px;
}

.shape-b {
  width: 520px;
  height: 520px;
  right: -180px;
  bottom: -220px;
  background: rgba(255, 255, 255, 0.06);
}

.shape-c {
  width: 180px;
  height: 180px;
  right: 12%;
  top: 12%;
  background: rgba(255, 255, 255, 0.05);
}

.login-card {
  position: relative;
  z-index: 1;
  width: min(420px, 100%);
  padding: 34px 34px 24px;
  border-radius: 22px;
  background: #fff;
  box-shadow: 0 28px 70px rgba(15, 23, 42, 0.28);
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--border);
}

.login-logo {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 13px;
  background: linear-gradient(135deg, #2563eb, #5b9bff);
  color: #fff;
  box-shadow: 0 8px 18px rgba(37, 99, 235, 0.28);
}

.login-brand h1 {
  margin: 0;
  font-size: 17px;
  color: var(--text-strong);
}

.login-brand p {
  margin: 3px 0 0;
  font-size: 9px;
  letter-spacing: 0.12em;
  color: #94a3b8;
}

.login-intro {
  margin: 22px 0 20px;
}

.login-intro h2 {
  margin: 0;
  font-size: 21px;
  color: var(--text-strong);
}

.login-intro p {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-field {
  display: block;
}

.field-name {
  display: block;
  margin-bottom: 7px;
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}

.input-wrap {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 43px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  color: #93a7c7;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.input-wrap:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
}

.input-wrap input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: var(--text-strong);
}

.input-wrap input::placeholder {
  color: #aebbd0;
}

.pwd-toggle {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: none;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #94a3b8;
}

.pwd-toggle:hover {
  color: var(--primary);
  background: var(--primary-tint);
}

.captcha-row {
  display: flex;
  gap: 10px;
}

.captcha-input {
  flex: 1;
  min-width: 0;
}

.captcha-box {
  position: relative;
  width: 120px;
  height: 43px;
  flex: none;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  background: #eaf2ff;
}

.captcha-box:hover {
  border-color: var(--primary);
}

.captcha-svg {
  display: block;
  width: 100%;
  height: 100%;
}

.captcha-char {
  font-size: 22px;
  font-weight: 800;
  font-style: italic;
  fill: #1d4ed8;
  letter-spacing: 2px;
}

.captcha-refresh {
  position: absolute;
  right: 3px;
  bottom: 3px;
  display: grid;
  place-items: center;
  width: 17px;
  height: 17px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.9);
  color: var(--primary);
}

.login-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: -2px;
}

.remember {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--muted);
  cursor: pointer;
}

.remember input {
  width: 15px;
  height: 15px;
  accent-color: var(--primary);
  cursor: pointer;
}

.demo-btn {
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: 12px;
}

.demo-btn:hover {
  text-decoration: underline;
}

.error-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 11px;
  border-radius: 8px;
  background: #fff1f1;
  color: #e05252;
  font-size: 11.5px;
}

.login-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 44px;
  margin-top: 2px;
  border: 0;
  border-radius: 11px;
  background: linear-gradient(100deg, #2563eb, #4a86f7);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  box-shadow: 0 10px 22px rgba(37, 99, 235, 0.3);
  transition: transform 0.15s, box-shadow 0.15s;
}

.login-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 14px 26px rgba(37, 99, 235, 0.36);
}

.login-btn:disabled {
  opacity: 0.75;
  cursor: not-allowed;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.login-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  font-size: 11px;
  color: #94a3b8;
}

.login-foot > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.login-foot .app-icon {
  color: var(--primary);
}

.login-foot .version {
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--primary);
  font-weight: 700;
}

.login-copyright {
  position: absolute;
  bottom: 18px;
  left: 0;
  right: 0;
  z-index: 1;
  text-align: center;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.72);
}

@media (max-width: 480px) {
  .login-card {
    padding: 26px 22px 20px;
  }
}
</style>
