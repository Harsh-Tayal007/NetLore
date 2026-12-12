import type { ReactNode } from "react";

const shapes = {
  account: <><circle cx="12" cy="7.5" r="3.5" /><path d="M5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  docs: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6" /></>,
  flag: <path d="M5 21V4c5-4 8 4 14 0v10c-6 4-9-4-14 0" />,
  exit: <path d="M10 17l5-5-5-5m5 5H3m10-8h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-6" />,
  external: <path d="M13 5h6v6m0-6-9 9m9-1v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  discover: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" /></>,
  home: <path d="m3 10 9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
  library: <><rect x="3" y="4" width="4" height="16" rx="1" /><rect x="8" y="4" width="4" height="16" rx="1" /><path d="m14 5 4-1 4 15-4 1Z" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  share: <><path d="M12 16V3m-4 4 4-4 4 4M6 11H4v10h16V11h-2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  settings: <><path d="M4 7h16M4 12h16M4 17h16" /><circle cx="8" cy="7" r="2" fill="var(--nl-surface)" /><circle cx="15" cy="12" r="2" fill="var(--nl-surface)" /><circle cx="10" cy="17" r="2" fill="var(--nl-surface)" /></>,
  sidebar: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>,
  shield: <path d="M12 3c3 2 5 3 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6c3 0 5-1 8-3z" />,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
  tools: <><path d="m14 6 4 4 3-3a5 5 0 0 1-6 6l-7 7-4-4 7-7a5 5 0 0 1 6-6z" /></>,
  archive: <><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v12h14V8m-9 5h4" /></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  bookmark: <path d="M6 4h12v17l-6-4-6 4z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  ratio: <path d="M4 20h16M7 16v-4m5 4V8m5 8V4" />,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0" /></>,
  code: <path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18" />,
  layers: <path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5" />,
  globe: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
  grid: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
  list: <path d="M7 6h13M7 12h13M7 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  folder: <path d="M3 7V5h7l2 2h9v12H3zM3 10h18" />,
  filter: <path d="M4 5h16l-6 7v6l-4 2v-8z" />,
  edit: <path d="m14 6 4 4m-13 9 4-1L20 7l-4-4L5 14z" />,
  play: <path d="M6 4v16l13-8z" />,
  chat: <path d="M4 4h16v13H9l-5 4zM8 9h8m-8 4h5" />,
  split: <path d="M4 5h4l10 14h3m-4-4 4 4-4 4M4 19h4l10-14h3m-4-4 4 4-4 4" />,
  percent: <><circle cx="7" cy="7" r="3" /><circle cx="17" cy="17" r="3" /><path d="M5 19 19 5" /></>,
  sparkles: <><path d="m11 3 2.2 5.8L19 11l-5.8 2.2L11 19l-2.2-5.8L3 11l5.8-2.2ZM19 3v5m-2.5-2.5h5M19 16v5m-2.5-2.5h5" /></>,
  palette: <><path d="M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1-3.7 1.3 1.3 0 0 1 .8-2.3H17a4 4 0 0 0 4-4 9 9 0 0 0-9-8Z" /><path d="M7.5 10h.01M10 7h.01M14 7h.01M17 10h.01" /></>,
  group: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m2 3a4 4 0 0 1 2 4v2" /></>,
  shapes: <><rect x="3" y="4" width="7" height="7" rx="1" /><circle cx="17.5" cy="7.5" r="3.5" /><path d="m12 13 5 8H7Z" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof shapes;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.65"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>;
}
