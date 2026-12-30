/**
 * 需求分析与提议 API：按需求查询已存提议、提交新提议。
 * 提出人 / 迭代版本号快照 / 提议时间均由后端写入。
 */
import { request } from './http'

/**
 * 查询已存提议（按 id 倒序，最新在前）。
 * - version（迭代版本号）trim 后非空：按版本快照查询，「重新导入」同版本会生成新需求行，
 *   按版本仍能读到该迭代此前提交的全部提议；
 * - 否则按 requirementId 查询。
 */
export function listProposals(requirementId, version) {
  const v = typeof version === 'string' ? version.trim() : ''
  const params = v
    ? new URLSearchParams({ version: v })
    : new URLSearchParams({ requirement_id: String(requirementId) })
  return request(`/proposals?${params.toString()}`)
}

/** 提交一条提议，返回入库后的完整记录 */
export function createProposal({ requirementId, proposalType, chapter, content }) {
  return request('/proposals', {
    method: 'POST',
    body: {
      requirement_id: requirementId,
      proposal_type: proposalType,
      chapter,
      content
    }
  })
}
