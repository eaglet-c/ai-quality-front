<script setup>
/**
 * 章节大纲树（递归渲染 H2/H3/H4）。
 * node: { id, no, plain_title, level, content, children }
 * 以 node.id 为选中 key，点击章节行即可选中查看正文。
 */
defineOptions({ name: 'ChapterTree' })

const props = defineProps({
  nodes: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' }
})

const emit = defineEmits(['select'])

function label(node) {
  return node.no ? `${node.no} ${node.plain_title}` : node.plain_title
}
</script>

<template>
  <div class="chapter-tree">
    <div v-for="node in nodes" :key="node.id" class="tree-group">
      <div
        class="tree-row level2"
        :class="{ active: selectedId === node.id }"
        :title="label(node)"
        @click="emit('select', node)"
      >
        <span class="tree-label">{{ label(node) }}</span>
      </div>

      <div v-if="node.children?.length" class="tree-children">
        <div
          v-for="sub in node.children"
          :key="sub.id"
          class="tree-row level3"
          :class="{ active: selectedId === sub.id }"
          :title="label(sub)"
          @click="emit('select', sub)"
        >
          <span class="tree-label">{{ label(sub) }}</span>
        </div>

        <template v-for="sub in node.children" :key="sub.id">
          <div
            v-for="subsub in sub.children || []"
            :key="subsub.id"
            class="tree-row level4"
            :class="{ active: selectedId === subsub.id }"
            :title="label(subsub)"
            @click="emit('select', subsub)"
          >
            <span class="tree-label">{{ label(subsub) }}</span>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chapter-tree {
  display: flex;
  flex-direction: column;
}

.tree-group + .tree-group {
  border-top: 1px dashed var(--border);
}

.tree-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  cursor: pointer;
  color: #475569;
  font-size: 12px;
  line-height: 1.45;
  transition: background 0.15s;
}

.tree-row:hover {
  background: var(--primary-tint);
}

.tree-row.active {
  background: var(--primary-light);
  color: var(--primary-dark);
  font-weight: 600;
}

.tree-row.level2 {
  padding-top: 7px;
  padding-bottom: 7px;
  font-weight: 600;
  color: var(--text-strong);
}

.tree-row.level3 {
  padding-left: 22px;
}

.tree-row.level4 {
  padding-left: 36px;
  font-size: 11.5px;
  color: var(--muted);
}

.tree-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
