import { directorySlug } from "../directory/input";
import { searchKinds, type SearchKind } from "../search/input";

export type GraphKey = { kind: SearchKind; slug: string };
export type GraphNode = GraphKey & { title: string; description: string };
export type GraphRelation = "fandom-link" | "creator-link" | "pack-item" | "pack-fandom" | "alternative";
export type GraphEdge = { source: string; target: string; relation: GraphRelation };
export type PublicGraph = { nodes: GraphNode[]; edges: GraphEdge[] };

export const graphId = ({ kind, slug }: GraphKey) => `${kind}:${slug}`;
export const graphBase = "/graph";
export const maxGraphBranches = 3;
export const graphIcons = { fandom: "chat", creator: "account", resource: "discover", archive: "archive", pack: "layers" } as const;

function readKey(raw: string | string[] | undefined): GraphKey | undefined {
  if (typeof raw !== "string") return;
  const [kind, slug, extra] = raw.split(":", 3);
  const match = searchKinds.find((value) => value === kind);
  const result = directorySlug.safeParse(slug);
  if (extra === undefined && match && result.success) return { kind: match, slug: result.data };
}

export function readGraphBranches(focus: string | string[] | undefined, expand: string | string[] | undefined) {
  const root = readKey(focus);
  if (!root) return [];
  const branches = new Map([[graphId(root), root]]);
  for (const raw of (Array.isArray(expand) ? expand : [expand]).slice(0, maxGraphBranches - 1)) {
    const key = readKey(raw);
    if (key) branches.set(graphId(key), key);
  }
  return [...branches.values()];
}

export function graphHref(branches: readonly GraphKey[]) {
  if (!branches.length) return graphBase;
  const params = new URLSearchParams({ focus: graphId(branches[0]) });
  branches.slice(1, maxGraphBranches).forEach((key) => params.append("expand", graphId(key)));
  return `${graphBase}?${params}`;
}

export function graphPositions(nodes: readonly GraphNode[], grouped: boolean, focusId?: string) {
  if (grouped) return Object.fromEntries(searchKinds.flatMap((kind, column) => nodes.filter((node) => node.kind === kind)
    .map((node, row) => [graphId(node), { x: column * 225, y: row * 92 }])));
  const leaves = nodes.filter((node) => graphId(node) !== focusId);
  const radius = Math.max(220, leaves.length * 36);
  const positions = Object.fromEntries(leaves.map((node, index) => {
    const angle = (index / leaves.length - .25) * 2 * Math.PI;
    return [graphId(node), { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }];
  }));
  if (focusId) positions[focusId] = { x: 0, y: 0 };
  return positions;
}
