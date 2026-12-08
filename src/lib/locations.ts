import type { Location } from "@/lib/types";

export type LocationNode = Location & {
  children: LocationNode[];
  fullPath: string;
  depth: number;
};

export function buildLocationTree(locations: Location[]) {
  const nodes = new Map<string, LocationNode>();
  const roots: LocationNode[] = [];

  for (const location of locations) {
    nodes.set(location.id, { ...location, children: [], fullPath: location.name, depth: 0 });
  }

  for (const node of nodes.values()) {
    if (node.parentId && nodes.has(node.parentId)) {
      nodes.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (items: LocationNode[]) => {
    items.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, "zh-Hans-CN"));
    for (const item of items) sortNodes(item.children);
  };

  const attachPath = (items: LocationNode[], parentPath = "", depth = 0) => {
    for (const item of items) {
      item.depth = depth;
      item.fullPath = parentPath ? `${parentPath} / ${item.name}` : item.name;
      attachPath(item.children, item.fullPath, depth + 1);
    }
  };

  sortNodes(roots);
  attachPath(roots);
  return { roots, nodes };
}

export function flattenLocationTree(nodes: LocationNode[]) {
  const items: LocationNode[] = [];
  const walk = (node: LocationNode) => {
    items.push(node);
    for (const child of node.children) walk(child);
  };
  for (const node of nodes) walk(node);
  return items;
}

export function locationFullPath(locations: Location[], locationId?: string | null) {
  if (!locationId) return "";
  const { nodes } = buildLocationTree(locations);
  return nodes.get(locationId)?.fullPath ?? "";
}

export function descendantLocationIds(locations: Location[], locationId: string) {
  const { nodes } = buildLocationTree(locations);
  const root = nodes.get(locationId);
  if (!root) return [];
  const ids: string[] = [];
  const walk = (node: LocationNode) => {
    ids.push(node.id);
    for (const child of node.children) walk(child);
  };
  walk(root);
  return ids;
}
