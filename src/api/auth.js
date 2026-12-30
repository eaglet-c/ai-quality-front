/**
 * 认证相关 API 封装与 token 存取。
 * 开发环境经 Vite 代理访问后端（见 vite.config.js 的 /api 代理）。
 */
import { request } from './http'

const TOKEN_KEY = 'aq_token'
const USER_KEY = 'aq_user'

/** 登录，成功返回 { access_token, token_type } */
export function login(username, password) {
  return request('/auth/login', {
    method: 'POST',
    body: { username, password }
  })
}

/** 获取当前用户信息（需有效 token） */
export function fetchMe(token) {
  return request('/auth/me', { token })
}

/** 记住我 → localStorage；否则仅本次会话（sessionStorage） */
export function saveSession(token, user, remember = false) {
  const storage = remember ? localStorage : sessionStorage
  storage.setItem(TOKEN_KEY, token)
  storage.setItem(USER_KEY, JSON.stringify(user))
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY)
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY))
  } catch {
    return null
  }
}

/** 刷新恢复会话后同步本地用户缓存（沿用原存储位置：localStorage 有 token 即「记住我」） */
export function syncUser(user) {
  const storage = localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage
  storage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearSession() {
  ;[localStorage, sessionStorage].forEach((s) => {
    s.removeItem(TOKEN_KEY)
    s.removeItem(USER_KEY)
  })
}
