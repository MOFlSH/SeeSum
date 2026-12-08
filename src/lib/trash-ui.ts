export function trashEmptyState() {
  return {
    title: "回收站是空的",
    description: "删除的资产会暂存在这里，你可以在需要时恢复它们。"
  };
}

export function trashToolbarState(selectedIds: string[], hasRows: boolean) {
  return {
    selectedCount: selectedIds.length,
    canRestoreSelected: selectedIds.length > 0,
    canClearAll: hasRows
  };
}
