export const articleTop = "handbook-top";

export function readArticleAnchor(hash: string, ids: readonly string[]) {
  if (!hash.startsWith("#")) return null;
  try {
    const id = decodeURIComponent(hash.slice(1));
    return id === articleTop || ids.includes(id) ? id : null;
  } catch {
    return null;
  }
}

export function activeSection(positions: readonly { id: string; top: number }[], readingLine: number, atEnd: boolean) {
  if (atEnd) return positions.at(-1)?.id;
  let current = positions[0]?.id;
  for (const { id, top } of positions) {
    if (top > readingLine) break;
    current = id;
  }
  return current;
}
