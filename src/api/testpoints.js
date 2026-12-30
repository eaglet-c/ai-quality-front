/**
 * 测试点 API：挂在业务模块（test_modules）下的测试点维护（列表/创建/修改/删除/批量删除）。
 */
import { request } from './http'

/** 某需求的全部测试点（一次拉全量，前端按模块过滤与统计） */
export function listTestPoints(requirementId) {
  return request(`/test-points?requirement_id=${requirementId}`)
}

/** 新建测试点：{ requirement_id, module_id, name, priority, description } */
export function createTestPoint(payload) {
  return request('/test-points', { method: 'POST', body: payload })
}

/** 修改测试点：module_id / name / priority / description（module_id 允许改归属） */
export function updateTestPoint(id, payload) {
  return request(`/test-points/${id}`, { method: 'PATCH', body: payload })
}

/** 删除单个测试点 */
export function deleteTestPoint(id) {
  return request(`/test-points/${id}`, { method: 'DELETE' })
}

/** 复选批量删除（限定同一需求），返回 { deleted: n } */
export function deleteTestPoints(requirementId, ids) {
  return request('/test-points/batch', {
    method: 'DELETE',
    body: { requirement_id: requirementId, ids }
  })
}