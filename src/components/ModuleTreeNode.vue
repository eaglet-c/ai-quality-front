<script setup>
import AppIcon from './AppIcon.vue'

/**
 * 模块树递归节点：业务模块 → 可选中导航 + 行内操作（新建子模块 / 重命名 / 删除）。
 * 递归层级的 toggle/select/rename/create-child/remove 事件需在每一层重新 emit
 * （Vue 事件不会跨组件冒泡）。
 */
defineOptions({ name: 'ModuleTreeNode' })

const props = defineProps({
  node: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  // 当前节点是否展开（由父级按 expandedIds 计算）
  expanded: { type: Boolean, default: true },
  // 全部展开状态集合（透传给递归子层自行计算）
  expandedIds: { type: Object, required: true },
  // 节点 id → 聚合测试点数（含子孙）
  counts: { type: Object, default: () => ({}) },
  selectedId: { type: [Number, String], default: '' }
})

const emit = defineEmits(['toggle', 'select', 'rename', 'create-child', 'remove'])

function hasChildren(node) {
  return (node.children?.length || 0) > 0
}
</script>

<template>
  <div>
    <div
      class="tree-row"
      :class="{ active: selectedId === node.id }"
      :style="{ paddingLeft: `${10 + depth * 14}px` }"
      :title="node.name"
      @click="emit('select', node)"
    >
      <!-- 展开/收缩：叶子节点占位不占点击 -->
      <button
        v-if="hasChildren(node)"
        class="tree-chevron"
        :aria-label="expanded ? '收缩' : '展开'"
        @click.stop="emit('toggle', node)"
      >
        <AppIcon :name="expanded ? 'chevron-down' : 'chevron-right'" :size="13" />
      </button>
      <span v-else class="tree-chevron tree-chevron-leaf"></span>
      <AppIcon :name="hasChildren(node) ? 'folder' : 'box'" :size="13" class="tree-folder" />
      <span class="tree-label">{{ node.name }}</span>
      <span v-if="counts[node.id]" class="tree-count">{{ counts[node.id] }}</span>

      <!-- 行内操作：新建子模块 / 重命名 / 删除（hover 显示） -->
      <span class="tree-actions" @click.stop>
        <button class="tree-act" title="新建子模块" aria-label="新建子模块" @click="emit('create-child', node)">
          <AppIcon name="plus" :size="12" />
        </button>
        <button class="tree-act" title="重命名" aria-label="重命名" @click="emit('rename', node)">
          <AppIcon name="edit" :size="12" />
        </button>
        <button class="tree-act danger" title="删除" aria-label="删除" @click="emit('remove', node)">
          <AppIcon name="trash" :size="12" />
        </button>
      </span>
    </div>

    <template v-if="hasChildren(node) && expanded">
      <ModuleTreeNode
        v-for="child in node.children"
        :key="child.id"
        :node="child"
        :depth="depth + 1"
        :expanded="expandedIds.has(child.id)"
        :expanded-ids="expandedIds"
        :counts="counts"
        :selected-id="selectedId"
        @toggle="emit('toggle', $event)"
        @select="emit('select', $event)"
        @rename="emit('rename', $event)"
        @create-child="emit('create-child', $event)"
        @remove="emit('remove', $event)"
      />
    </template>
  </div>
</template>

<style scoped>
.tree-row {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding-right: 8px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 12px;
  color: var(--text);
  white-space: nowrap;
}

.tree-row:hover {
  background: var(--primary-tint);
}

.tree-row.active {
  background: var(--primary-light);
  color: var(--primary-dark);
  font-weight: 600;
}

.tree-chevron {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.tree-chevron:hover {
  background: rgba(37, 99, 235, 0.12);
  color: var(--primary);
}

.tree-chevron-leaf {
  cursor: default;
}

.tree-folder {
  flex: none;
  color: #f0a832;
}

.tree-row.active .tree-folder {
  color: var(--primary);
}

.tree-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tree-count {
  flex: none;
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--primary-light);
  color: var(--primary-dark);
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
  font-variant-numeric: tabular-nums;
}

/* 行内操作：默认隐藏，hover 行时显示 */
.tree-actions {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  flex: none;
  opacity: 0;
  transition: opacity 0.12s;
}

.tree-row:hover .tree-actions {
  opacity: 1;
}

.tree-row.active .tree-actions {
  opacity: 1;
}

.tree-act {
  display: grid;
  place-items: center;
  width: 19px;
  height: 19px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.tree-act:hover {
  background: var(--primary-light);
  color: var(--primary);
}

.tree-act.danger:hover {
  background: #fee2e2;
  color: #dc2626;
}
</style>