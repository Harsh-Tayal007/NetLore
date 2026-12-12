const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const hues = ["blue", "teal", "amber", "green", "rose", "slate"] as const;

export function monogram(title: string) {
  const words = title.normalize("NFC").match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  const limit = words.length > 1 ? 1 : 2;
  const initials = words.slice(0, 2).flatMap((word) =>
    Array.from(graphemes.segment(word), ({ segment }) => segment).slice(0, limit),
  );
  return initials.join("").toLocaleUpperCase("en") || "?";
}

export function hueFor(slug: string) {
  let hash = 0;
  for (const character of slug) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  return hues[hash % hues.length];
}
