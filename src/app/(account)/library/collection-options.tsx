import type { CollectionDto } from "../../../modules/library/types";

export function CollectionOptions({ collections, exclude }: { collections: CollectionDto[]; exclude?: string }) {
  const byId = new Map(collections.map((item) => [item.id, item]));
  return collections.filter((item) => item.id !== exclude).map((item) => {
    const titles = [item.title];
    let parent = item.parentId;
    for (let depth = 1; parent && depth < 8; depth++) {
      const node = byId.get(parent);
      if (!node) break;
      titles.unshift(node.title);
      parent = node.parentId;
    }
    return <option value={item.id} key={item.id}>{titles.join(" / ")}</option>;
  });
}
