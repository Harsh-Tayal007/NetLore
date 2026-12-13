import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { shareLayouts, shareTargets, type CardTheme, type ShareLayout, type ShareRecord } from "./model";

// Fontconfig initializes lazily on the first SVG text render.
if (process.env.VERCEL === "1") process.env.FONTCONFIG_FILE = join(process.cwd(), "public", "fonts", "fonts.conf");

const palettes = {
  light: { paper:"#F2F5FB", surface:"#FFFFFF", ink:"#101521", muted:"#4A5568", line:"#D4DEEF" },
  dark: { paper:"#070A12", surface:"#121828", ink:"#EEF2FA", muted:"#A9B4CA", line:"#2D3A53" },
};
const accents = { resource:["#2B4FBB","#8FA9F2"], archive:["#805200","#FFC46E"], fandom:["#9E3D77","#F2A5D4"],
  creator:["#1E7348","#7DE0A6"], pack:["#285496","#A6C8F5"], lost:["#AB2923","#FFA29B"] } as const;
const wordmarks = {
  light: readFileSync(join(process.cwd(), "public", "branding", "wordmark-light.svg"), "utf8"),
  dark: readFileSync(join(process.cwd(), "public", "branding", "wordmark-dark.svg"), "utf8"),
};
const motifs = {
  resource: '<circle cx="42" cy="42" r="24"/><ellipse cx="42" cy="42" rx="11" ry="24"/><path d="M19 42h46"/>',
  archive: '<rect x="20" y="20" width="44" height="12" rx="2"/><path d="M24 32v29h36V32M37 43h10"/>',
  fandom: '<path d="M21 24h42v29H39l-12 8v-8h-6ZM30 35h24m-24 8h16"/>',
  creator: '<circle cx="42" cy="34" r="10"/><path d="M22 62c2-12 10-17 20-17s18 5 20 17"/>',
  pack: '<path d="m19 34 23-13 23 13-23 13zM19 43l23 13 23-13M19 52l23 13 23-13"/>',
  lost: '<circle cx="37" cy="36" r="17"/><path d="m49 49 14 14"/>',
};
const xml = (text: string) => text.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu, " ").replace(/[<>&"']/g,
  (value) => ({ "<":"&lt;", ">":"&gt;", "&":"&amp;", "\"":"&quot;", "'":"&apos;" })[value]!);
const segmenter = new Intl.Segmenter(undefined,{ granularity:"grapheme" });
const measure = (part: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}]/u.test(part) ? 2 : 1;

export function cardLines(value: string, columns: number, maximum: number) {
  const symbols = Array.from(segmenter.segment(value.trim().replace(/\s+/g," ")), ({ segment }) => segment);
  const lines: string[] = [];
  while (symbols.length && lines.length < maximum) {
    let end = 0, space = -1, width = 0;
    while (end < symbols.length && width+measure(symbols[end]) <= columns) {
      if (symbols[end] === " ") space = end;
      width += measure(symbols[end++]);
    }
    if (end < symbols.length && space > end/2) end = space + 1;
    const line = symbols.splice(0,Math.max(1,end)).join("").trim();
    lines.push(line);
  }
  if (symbols.length) lines[lines.length-1] += "…";
  return lines;
}

export function shareCardSvg(record: ShareRecord, layout: ShareLayout, theme: CardTheme) {
  const { width,height } = shareLayouts[layout];
  const palette = palettes[theme];
  const accent = accents[record.kind][theme==="dark" ? 1 : 0];
  const small = layout==="compact", square = layout==="square";
  const x = small ? 48 : 76;
  const titleSize = small ? 48 : square ? 76 : 72;
  const bodySize = small ? 22 : square ? 32 : 30;
  const titleY = square ? 355 : small ? 194 : 252;
  const title = cardLines(record.title,small ? 21 : square ? 18 : 25,square ? 4 : 3);
  const description = cardLines(record.description,small ? 40 : square ? 42 : 55,square ? 4 : 2);
  const bodyY = titleY+(title.length-1)*titleSize*1.1+bodySize*1.85;
  const emblemX = width-x-(small ? 112 : 170);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="${palette.paper}"/>
    <rect x="${x/2}" y="${x/2}" width="${width-x}" height="${height-x}" rx="${small ? 24 : 35}" fill="${palette.surface}" stroke="${palette.line}" stroke-width="2"/>
    <path d="M${emblemX-36} 0L${width} ${square ? 420 : 250}M${emblemX+24} 0L${width} ${square ? 320 : 150}" fill="none" stroke="${accent}" opacity=".22" stroke-width="2"/>
    <g transform="translate(${emblemX},${small ? 48 : 76}) scale(${small ? 1.17 : 1.82})" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <rect width="84" height="84" rx="19" stroke-opacity=".4"/>${motifs[record.kind]}
    </g>
    <g transform="translate(${x},${small ? 47 : 70}) scale(${small ? .59 : .83})">${wordmarks[theme]}</g>
    <g font-family="Segoe UI, Arial, IBM Plex Sans, sans-serif">
      <text x="${x}" y="${square ? 244 : small ? 135 : 171}" fill="${accent}" font-size="${small ? 18 : 25}" font-weight="600">${xml(cardLines(`${shareTargets[record.kind].label} · ${record.category}`,small ? 42 : 54,1)[0] ?? "")}</text>
      ${title.map((line,index) => `<text x="${x}" y="${titleY+index*titleSize*1.1}" font-size="${titleSize}" font-weight="700" fill="${palette.ink}">${xml(line)}</text>`).join("")}
      ${description.map((line,index) => `<text x="${x}" y="${bodyY+index*bodySize*1.35}" font-size="${bodySize}" fill="${palette.muted}">${xml(line)}</text>`).join("")}
    </g>
  </svg>`;
}

const cachedCards = new Map<string, Buffer>();
const cacheBytesLimit = 4 * 1024 * 1024;
let cacheBytes = 0;

export async function renderShareCard(record: ShareRecord, layout: ShareLayout, theme: CardTheme) {
  // The route still reads the current public projection on every request.
  const key = JSON.stringify([record.kind, record.title, record.description, record.category, layout, theme]);
  const cached = cachedCards.get(key);
  if (cached) {
    cachedCards.delete(key);
    cachedCards.set(key, cached);
    return cached;
  }
  const card = await sharp(Buffer.from(shareCardSvg(record,layout,theme))).png().toBuffer();
  if (card.length <= cacheBytesLimit && !cachedCards.has(key)) {
    while (cacheBytes + card.length > cacheBytesLimit || cachedCards.size >= 32) {
      const oldest = cachedCards.keys().next().value!;
      cacheBytes -= cachedCards.get(oldest)!.length;
      cachedCards.delete(oldest);
    }
    cachedCards.set(key, card);
    cacheBytes += card.length;
  }
  return card;
}
