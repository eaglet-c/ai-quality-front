/**
 * 共享请求封装：
 * - 路径统一拼 /api/v1 前缀（开发环境经 Vite 代理，见 vite.config.js）
 * - 默认 JSON；body 为 FormData 时不设置 Content-Type（浏览器自动带 boundary）
 * - 传 token 时自动附加 Authorization: Bearer
 * - 处理 204 无响应体与 FastAPI detail（字符串或校验错误数组）
 */
import { getToken } from './auth'

function toMessage(detail) {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length) {
    return detail
      .map((d) => d.msg || JSON.stringify(d))
      .join('；')
  }
  return '请求失败，请稍后重试'
}

export function request(path, { method = 'GET', body, headers, token, signal } = {}) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  const finalHeaders = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(headers || {})
  }
  const authToken = token || getToken()
  if (authToken) finalHeaders.Authorization = `Bearer ${authToken}`

  return fetch(`/api/v1${path}`, {
    method,
    headers: finalHeaders,
    body: isFormData ? body : body != null ? JSON.stringify(body) : undefined,
    signal
  }).then(async (res) => {
    if (res.status === 204) return null
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      const err = new Error(toMessage(data && data.detail))
      err.status = res.status
      err.data = data
      throw err
    }
    return data
  })
}
