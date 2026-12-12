import { docs } from "./index";

function words(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) ?? [];
}

const entries = docs.flatMap((doc) => doc.sections.map((section) => ({
  href: `/docs/${doc.slug}#${section.id}`,
  module: doc.title,
  title: section.title,
  summary: section.summary,
  titleWords: words(`${doc.title} ${section.title}`),
  searchable: words([
    doc.title, section.title, section.summary, ...section.body, section.privacy, section.example,
    ...(section.steps ?? []), ...(section.limits ?? []),
    ...[...(section.workflow ?? []), ...(section.definitions ?? []), ...(section.formulas ?? [])].flatMap(({ title, detail }) => [title, detail]),
  ].join(" ")),
})));

export function searchDocs(query: string) {
  const terms = [...new Set(words(query.slice(0, 120)))];
  if (!terms.length) return [];
  return entries.flatMap((entry) => {
    if (!terms.every((term) => entry.searchable.some((word) => word.startsWith(term)))) return [];
    return [{ entry, score: terms.filter((term) => entry.titleWords.some((word) => word.startsWith(term))).length }];
  }).sort((a, b) => b.score - a.score).map(({ entry: { href, module, title, summary } }) => ({ href, module, title, summary }));
}
