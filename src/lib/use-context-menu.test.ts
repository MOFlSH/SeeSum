import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTEXT_MENU_WIDTH,
  resolveContextMenuPosition,
  type ContextMenuAnchor
} from "./use-context-menu";

const viewport = { width: 1280, height: 800 };

function kebabAnchor(overrides: {
  anchorRect?: { left: number; top: number; width: number; height: number };
  triggerRect?: { left: number; top: number; right: number; bottom: number };
}): ContextMenuAnchor {
  return {
    id: "card",
    mode: "trigger",
    anchorRect: overrides.anchorRect ?? { left: 40, top: 100, width: 280, height: 320 },
    triggerRect: overrides.triggerRect ?? { left: 280, top: 108, right: 312, bottom: 140 }
  };
}

test("kebab 菜单以卡片为锚点，右缘对齐按钮右缘并落在卡片内部", () => {
  // 回归：以前游戏卡用 trigger 自身当锚点，得到 left = -146px，菜单跑到卡片左侧外面。
  const position = resolveContextMenuPosition(kebabAnchor({}), 90, viewport);
  assert.equal(position.left, 312 - 40 - CONTEXT_MENU_WIDTH);
  assert.equal(position.top, 140 - 100 + 6);
  assert.ok(position.left > 0);
});

test("卡片贴近视口左侧时菜单收进视口，不会溢出屏幕", () => {
  const position = resolveContextMenuPosition(
    kebabAnchor({
      anchorRect: { left: 0, top: 100, width: 160, height: 320 },
      triggerRect: { left: 120, top: 108, right: 152, bottom: 140 }
    }),
    90,
    viewport
  );
  assert.equal(position.left, 12);
});

test("按钮下方放不下时菜单翻到按钮上方", () => {
  const position = resolveContextMenuPosition(
    kebabAnchor({
      anchorRect: { left: 40, top: 600, width: 280, height: 190 },
      triggerRect: { left: 280, top: 620, right: 312, bottom: 652 }
    }),
    190,
    viewport
  );
  assert.equal(position.top, 620 - 600 - 6 - 190);
});

test("右键菜单靠近视口右下角时向左上展开", () => {
  const position = resolveContextMenuPosition(
    {
      id: "card",
      mode: "pointer",
      anchorRect: { left: 0, top: 700, width: 600, height: 100 },
      point: { x: 1150, y: 790 }
    },
    190,
    viewport
  );
  assert.equal(position.left, 1150 - CONTEXT_MENU_WIDTH);
  assert.equal(position.top, viewport.height - 12 - 190 - 700);
});