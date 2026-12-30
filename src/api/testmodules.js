/**
 * 业务模块 API：AI 生成的业务模块树维护（列表/创建/重命名/级联删除）。
 */
import { request } from './http'

/** 某需求的业务模块平铺列表（前端按 parent_id 组装树） */
export function listTestModules(requirementId) {
  return request(`/test-modules?requirement_id=${requirementId}`)
}

/** 新建模块：{ requirement_id, parent_id?, name }（parent_id 缺省为根模块） */
export function createTestModule(payload) {
  return request('/test-modules', { method: 'POST', body: payload })
}

/** 重命名模块：{ name } */
export function updateTestModule(id, payload) {
  return request(`/test-modules/${id}`, { method: 'PATCH', body: payload })
}

/** 删除模块（级联删除子孙模块与全部测试点），返回 { deleted_modules, deleted_points } */
export function deleteTestModule(id) {
  return request(`/test-modules/${id}`, { method: 'DELETE' })
}