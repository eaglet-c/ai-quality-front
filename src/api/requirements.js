/**
 * 需求文档 API：导入（multipart 上传）、列表、详情、状态轮询、删除。
 */
import { request } from './http'

/**
 * 导入 Markdown 需求文档（含迭代版本号），返回完整 RequirementOut。
 * - 默认（导入需求文档）：版本号已存在则后端直接返回已有记录（cache_hit=true），status 可能为 scoring/scored
 * - reimport=true（重新导入）：始终新入库并重新触发评分，status=scoring
 */
export function importRequirement(file, version, { reimport = false } = {}) {
  const form = new FormData()
  form.append('file', file)
  if (version) form.append('version', version)
  if (reimport) form.append('reimport', 'true')
  return request('/requirements/import', { method: 'POST', body: form })
}

/** 当前登录用户一周内参与过评审/提议的版本号列表：{ versions: [...] } */
export function getParticipatedVersions() {
  return request('/requirements/participated-versions')
}

/** 按迭代版本号直接加载该版本最新需求（cache_hit=true） */
export function getRequirementByVersion(version) {
  const query = new URLSearchParams({ version: String(version) }).toString()
  return request(`/requirements/by-version?${query}`)
}

/** 需求文档摘要列表 */
export function getRequirements(params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== '')
  ).toString()
  return request(`/requirements${query ? `?${query}` : ''}`)
}

/** 需求详情（章节树 + 打分详情） */
export function getRequirement(id) {
  return request(`/requirements/${id}`)
}

/** 轻量状态轮询：{ id, status, total_score, score_error, updated_at } */
export function getRequirementStatus(id) {
  return request(`/requirements/${id}/status`)
}

/** 删除需求 */
export function deleteRequirement(id) {
  return request(`/requirements/${id}`, { method: 'DELETE' })
}

/** 查询某需求已保存的确认章节列表（含正文，供核验/后续展示） */
export function listSelectedChapters(id) {
  return request(`/requirements/${id}/selected-chapters`)
}

/** 已确认章节数（轻量）：{ requirement_id, count } */
export function getSelectedChapterCount(id) {
  return request(`/requirements/${id}/selected-chapters/count`)
}

/** 全量覆盖保存需求分析阶段勾选确认的章节，返回 { requirement_id, count } */
export function saveSelectedChapters(id, chapters) {
  return request(`/requirements/${id}/selected-chapters`, {
    method: 'POST',
    body: { chapters }
  })
}

/** 评审通过记录列表（后端按 reviewed_at、id 倒序：最近通过在前；无记录返回 []） */
export function listReviews(id) {
  return request(`/requirements/${id}/reviews`)
}

/** 标记当前登录用户通过评审（同人重复点击刷新时间），返回 { requirement_id, count } */
export function submitReview(id) {
  return request(`/requirements/${id}/reviews`, { method: 'POST' })
}

/** 评审会议记录列表（每条需求至多一条，按 id 倒序；无记录返回 []） */
export function getReviewMeetings(id) {
  return request(`/requirements/${id}/review-meetings`)
}

/** 确认评审会议结论与时间（upsert：每条需求一条，重复确认覆盖），返回入库后的完整记录 */
export function submitReviewMeeting(id, conclusion) {
  return request(`/requirements/${id}/review-meetings`, {
    method: 'POST',
    body: { conclusion }
  })
}

/**
 * 手动触发 AI 生成（重新生成）业务模块与测试点。
 * 生成中 409（约 15 分钟内）；返回 { requirement_id, status, error, module_count, point_count, ... }
 */
export function generateTestPoints(id) {
  return request(`/requirements/${id}/generate-test-points`, { method: 'POST' })
}

/** 生成状态轮询：无记录时 status="none"；否则 pending/generating/done/failed */
export function getTestPointGenerationStatus(id) {
  return request(`/requirements/${id}/test-points-status`)
}
