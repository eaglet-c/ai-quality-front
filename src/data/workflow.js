export const menuItems = [
  { key: 'dashboard', label: 'dashboard', crumb: 'Dashboard', icon: 'dashboard' },
  { key: 'agent', label: 'Agent', crumb: '质量Agent', icon: 'agent' },
  { key: 'scene', label: '场景管理', crumb: '场景管理', icon: 'scene' },
  { key: 'task', label: '任务管理', crumb: '任务管理', icon: 'task' },
  { key: 'model', label: '模型配置', crumb: '模型配置', icon: 'model' },
  { key: 'tool', label: '工具接入', crumb: '工具接入', icon: 'tool' }
]

export const workSteps = [
  { id: 1, title: 'AI需求分析与评审', desc: '解析需求文档，输出评审要点与风险清单' },
  { id: 2, title: 'AI测试点管理', desc: '基于需求自动拆解测试点并维护测试范围' },
  { id: 3, title: 'AI用例管理', desc: '生成并管理测试用例，覆盖正向与异常场景' },
  { id: 4, title: 'AI用例评审', desc: '对用例完整性与有效性进行智能评审' },
  { id: 5, title: 'AI测试执行与缺陷管理', desc: '执行测试任务，跟踪缺陷闭环' },
  { id: 6, title: 'AI专项测试', desc: '开展性能、安全等专项测试分析' },
  { id: 7, title: 'AI测试报告', desc: '汇总测试结果，自动生成测试报告' },
  { id: 8, title: 'AI静态代码质量报告', desc: '扫描代码缺陷与规范问题，输出质量报告' },
  { id: 9, title: 'AI需求验收', desc: '依据验收标准完成需求验收确认' }
]

export const flowStages = [
  { name: '需求分析', desc: '上传需求 / 描述目标' },
  { name: '需求评审', desc: '确认评审结论' }
]
