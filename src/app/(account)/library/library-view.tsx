"use client";

import { useSyncExternalStore } from "react";
import { Icon, type IconName } from "../../../components/ui/icon";

const layouts = [
  { id: "compact", label: "Compact list", icon: "list" },
  { id: "comfortable", label: "Comfortable list", icon: "layers" },
  { id: "grid", label: "Grid", icon: "grid" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
type Layout = typeof layouts[number]["id"];
const key = "netlore-library-layout";
const localChange = "netlore-library-layout-change";
let fallback: Layout = "comfortable";

function readLayout(): Layout {
  try {
    const value = localStorage.getItem(key);
    return layouts.find(({ id }) => id === value)?.id ?? fallback;
  } catch {
    return fallback;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(localChange, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(localChange, onChange);
  };
}

export const useLibraryLayout = () => useSyncExternalStore(subscribe, readLayout, () => "comfortable" as const);

export function LibraryView({ layout }: { layout: Layout }) {
  return <fieldset className="library-view">
    <legend className="sr-only">Bookmark layout</legend>
    {layouts.map(({ id, label, icon }) => <label key={id} title={label}>
      <input type="radio" name="library-view" checked={layout === id} className="sr-only" onChange={() => {
        fallback = id;
        try { localStorage.setItem(key, id); } catch { /* Keep the view for this tab. */ }
        window.dispatchEvent(new Event(localChange));
      }} />
      <span className="library-view-icon"><Icon name={icon} size={17} /><span className="sr-only">{label}</span></span>
    </label>)}
  </fieldset>;
}
