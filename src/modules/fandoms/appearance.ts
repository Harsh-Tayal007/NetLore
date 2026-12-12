import { z } from "zod";

export const accentColors = {
  "violet": "#a78bfa",
  "indigo": "#818cf8",
  "lavender": "#c4b5fd",
  "blue": "#60a5fa",
  "sky": "#7dd3fc",
  "cyan": "#22d3ee",
  "teal": "#2dd4bf",
  "emerald": "#34d399",
  "green": "#4ade80",
  "lime": "#a3e635",
  "amber": "#fbbf24",
  "gold": "#eab308",
  "orange": "#fb923c",
  "crimson": "#e11d48",
  "red": "#f87171",
  "rose": "#fb7185",
  "pink": "#f472b6",
  "silver": "#cbd5e1",
  "slate": "#94a3b8",
  "monochrome": "#a3a3a3"
} as const;
export const bannerPaths = {
  "minimal": "M34 66h172",
  "gradient": "M0 102Q90 10 240 52M0 114Q100 25 240 65M0 126Q110 40 240 78",
  "network": "M25 82 80 35 119 76 165 27 212 87 119 76 25 82m55-47 85-8",
  "constellation": "M54 45l48 37 40-64 31 72 43-29M54 43v4m48 33v4m40-68v4m31 68v4m43-33v4",
  "mountains": "M0 111 55 39l29 42 48-63 91 94M116 40l16 11 13-10",
  "japanese-waves": "M0 90q30-54 60 0t60 0 60 0 60 0M0 104q30-54 60 0t60 0 60 0 60 0M0 118q30-54 60 0t60 0 60 0 60 0",
  "sakura": "M100 72q-52-35-19-44 13-21 26 19 34-48 51-19 22 22-24 35 52 21 23 39-20 25-40-18-25 43-47 18-24-25 30-30Z",
  "pixel-landscape": "M0 110h32V90h24V70h24V50h24v20h24V36h24V60h24v20h28v30h36",
  "manga-panels": "M22 18h196v90H22zM93 18l-15 90m79-90 16 90M22 65l61-12m80 18 55 9",
  "comic-halftone": "M120 15l10 30 31-20-8 28 40 2-32 18 31 25-45-8-10 25-21-25-36 16 10-29-42-15 43-11-9-25 29 17Z",
  "cyber-grid": "M10 110 95 52h50l85 58ZM46 87h148M70 70h100m-70-18-32 58m70-58 34 58",
  "circuit-board": "M0 30h73l29 30h40l23-25h75M0 87h57l25-19m43 6 27 27h88M42 22v16m146 55v16",
  "retro-terminal": "M25 22h190v84H25zM25 41h190M50 58l18 14-18 14m28 0h20",
  "abstract-geometry": "M24 95 66 24l42 71Zm96 0 36-73 60 65Z",
  "celestial": "M128 21a44 44 0 1 0 43 62 47 47 0 0 1-43-62Zm67 7v20m-10-10h20M62 40v16m-8-8h16",
  "music-waveform": "M10 63h22m10-10v20m10-36v52m10-43v33m10-64v95m10-74v52m10-61v68m10-42v21m10-49v74m10-98v126m10-77v28m10-48v65m10-51v36m10-27v18h58",
  "film-strip": "M0 28h240v70H0zM60 28v70m60-70v70m60-70v70M0 42h240M0 85h240",
  "ink-brush": "M0 90Q48 6 93 59t147-12M0 102Q49 25 93 71t147-12M0 111Q50 40 93 79t147-12",
  "paper-texture": "M18 28l47-3 42 4 64-3 40 2M14 53l31 4 40-4 42 5 77-4M16 82l70-5 52 4 79-4M76 106l60-4 75 4",
  "monochrome": "M0 90 240 30M0 105 240 45M0 120 240 60"
} as const;
export const communityIcons = {
  "anime": [
    "Anime",
    "M4 4h16v16H4zM10 8l6 4-6 4z"
  ],
  "manga": [
    "Manga",
    "M3 4h8l1 2 1-2h8v15h-8l-1 2-1-2H3zM12 6v15"
  ],
  "sword": [
    "Samurai and swords",
    "m4 20 5-5m-4-4 8 8m-6-6L17 3h4v4L11 17"
  ],
  "gaming": [
    "Gaming",
    "M7 8h10a5 5 0 0 1 4 6l-1 3q-2 3-5-1H9q-3 4-5 1l-1-3a5 5 0 0 1 4-6Zm-2 4h4m-2-2v4m9-2h.01m2 2h.01"
  ],
  "film": [
    "Film and animation",
    "M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"
  ],
  "music": [
    "Music",
    "M10 18V6l10-2v11m-10 3c0 4-6 4-6 1s6-4 6-1Zm10-3c0 4-6 4-6 1s6-4 6-1Z"
  ],
  "art": [
    "Art",
    "M12 3a9 9 0 1 0 0 18c3 0 2-3 3-4s6 1 6-5a9 9 0 0 0-9-9ZM7 10h.01M10 7h.01M15 7h.01M17 11h.01"
  ],
  "technology": [
    "Technology",
    "M6 6h12v12H6zM9 9h6v6H9zM9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"
  ],
  "code": [
    "Programming",
    "m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"
  ],
  "science": [
    "Science",
    "M9 3h6m-5 0v7l-6 9v2h16v-2l-6-9V3M7 15h10"
  ],
  "sports": [
    "Sports",
    "M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0ZM6 6l12 12M6 18 18 6"
  ],
  "literature": [
    "Literature",
    "M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 15a2 2 0 0 1 2-2h13M8 7h7"
  ],
  "fantasy": [
    "Fantasy",
    "m12 3 2 6 7 1-5 4 1 7-5-4-5 4 1-7-5-4 7-1z"
  ],
  "space": [
    "Space",
    "M9 15 4 20l1-6 4-3c4-7 8-8 12-8 0 4-1 8-8 12l-3 4-6 1m10-10h.01"
  ],
  "meme": [
    "Memes",
    "M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0Zm5 2q4 5 8 0M8 9h.01m8 0h.01"
  ],
  "nature": [
    "Nature",
    "M4 20c0-9 5-14 16-16 0 11-5 16-12 14m-4 2 10-10"
  ],
  "camera": [
    "Photography",
    "M3 7h4l2-3h6l2 3h4v13H3zM9 13a3 3 0 1 0 6 0 3 3 0 0 0-6 0Z"
  ]
} as const;

export const appearanceOptions = {"accent":["auto","violet","indigo","lavender","blue","sky","cyan","teal","emerald","green","lime","amber","gold","orange","crimson","red","rose","pink","silver","slate","monochrome"],"banner":["auto","orbit","signal","atlas","minimal","gradient","network","constellation","mountains","japanese-waves","sakura","pixel-landscape","manga-panels","comic-halftone","cyber-grid","circuit-board","retro-terminal","abstract-geometry","celestial","music-waveform","film-strip","ink-brush","paper-texture","monochrome"],"icon":["auto","globe","activity","grid","chat","flag","anime","manga","sword","gaming","film","music","art","technology","code","science","sports","literature","fantasy","space","meme","nature","camera"],"pattern":["auto","none","dots","lines","square-grid","isometric-grid","crosshatch","halftone","stars","waves","hexagons","checkerboard","circuit-traces","pixel","contours","rings"]} as const;
export const customAccent = /^#[0-9a-f]{6}$/i;
const monogram = z.string().normalize().refine((value) => /^text:[\p{L}\p{M}\p{N}]{1,6}$/u.test(value)
  && /[\p{L}\p{N}]/u.test(value.slice(5)) && !/\p{Default_Ignorable_Code_Point}/u.test(value));
export const fandomAppearance = z.object({
  accent: z.union([z.enum(appearanceOptions.accent), z.string().length(7).regex(customAccent)]),
  banner: z.enum(appearanceOptions.banner),
  icon: z.union([z.enum(appearanceOptions.icon), monogram]),
  pattern: z.enum(appearanceOptions.pattern),
});
export type FandomAppearance = z.infer<typeof fandomAppearance>;
export const automaticAppearance: FandomAppearance = { accent: "auto", banner: "auto", icon: "auto", pattern: "auto" };

export function resolveFandomAppearance(seed: string, appearance: FandomAppearance = automaticAppearance) {
  const hash = [...seed].reduce((value, char) => Math.imul(value, 31) + char.charCodeAt(0) | 0, 0) >>> 0;
  return {
    accent: appearance.accent === "auto" ? (["violet", "teal", "amber", "rose"] as const)[hash % 4] : appearance.accent,
    banner: appearance.banner === "auto" ? (["orbit", "signal", "atlas"] as const)[(hash >>> 3) % 3] : appearance.banner,
    icon: appearance.icon,
    pattern: appearance.pattern === "auto" ? (["dots", "lines", "none"] as const)[(hash >>> 6) % 3] : appearance.pattern,
  };
}

export function fandomAccentStyle(accent: string) {
  const color = Object.hasOwn(accentColors, accent) ? accentColors[accent as keyof typeof accentColors] : accent;
  if (color.length !== 7 || !customAccent.test(color)) return undefined;
  return { "--fandom-color": color } as React.CSSProperties;
}

