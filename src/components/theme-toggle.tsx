"use client";

import { createContext, useContext, useId, useState, useSyncExternalStore } from "react";
import { glassCookie, themeCookie, themeIsDark, type Theme } from "./theme";

const colorScheme = "(prefers-color-scheme: dark)";
const readSystemDark = () => window.matchMedia(colorScheme).matches;

function subscribeSystem(listener: () => void) {
  const preference = window.matchMedia(colorScheme);
  preference.addEventListener("change", listener);
  return () => preference.removeEventListener("change", listener);
}

export function useThemeAppearance(initial: Theme, initialReduced = false) {
  const [preference, setPreference] = useState(initial);
  const [reduced, setReduced] = useState(initialReduced);
  const systemDark = useSyncExternalStore(subscribeSystem, readSystemDark, () => undefined);
  const dark = themeIsDark(preference, systemDark);

  function choose(next: Theme) {
    document.documentElement.dataset.theme = next;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    const age = next === "system" ? 0 : 31536000;
    document.cookie = `${themeCookie}=${next}; Path=/; Max-Age=${age}; SameSite=Lax${secure}`;
    setPreference(next);
  }

  return {
    preference, dark, choose, reduced,
    reduce: (next: boolean) => {
      if (next) document.documentElement.dataset.glass = "off";
      else delete document.documentElement.dataset.glass;
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${glassCookie}=off; Path=/; Max-Age=${next ? 31536000 : 0}; SameSite=Lax${secure}`;
      setReduced(next);
    },
    toggle: () => choose(themeIsDark(preference, readSystemDark()) ? "light" : "dark"),
    system: () => choose("system"),
  };
}

export const ThemeAppearanceContext = createContext<ReturnType<typeof useThemeAppearance> | null>(null);

const themeOptions: { value: Theme; label: string }[] = [
  { value: "system", label: "Follow device" }, { value: "light", label: "Porcelain Light" }, { value: "dark", label: "Obsidian Dark" },
];

export function AppearanceSettings() {
  const appearance = useContext(ThemeAppearanceContext);
  const name = useId();
  if (!appearance) return null;
  return <div className="space-y-3"><fieldset className="appearance-options">
    <legend className="sr-only">Color theme</legend>
    {themeOptions.map(({ value, label }) => <label key={value} data-theme-option={value}>
      <input type="radio" name={name} checked={appearance.preference === value} onChange={() => appearance.choose(value)} />
      <span aria-hidden="true" className="appearance-swatch" /><span>{label}</span>
    </label>)}
  </fieldset>
    <label className="share-check"><input type="checkbox" checked={appearance.reduced}
      onChange={(event) => appearance.reduce(event.currentTarget.checked)} />
      <span>Reduce glass effects<span className="block text-meta text-ink-muted">Use solid surfaces on this device.</span></span>
    </label>
  </div>;
}

export function ThemeToggle({ dark, onToggle }: { dark: boolean | undefined; onToggle: () => void }) {
  const maskId = `theme-moon-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  return <button className="icon-button theme-toggle" type="button" aria-label="Dark mode" aria-pressed={dark}
    title={dark === undefined ? "Switch appearance" : dark ? "Switch to Porcelain Light" : "Switch to Obsidian Dark"} onClick={onToggle}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <mask id={maskId}>
        <rect width="24" height="24" fill="white" />
        <circle className="theme-mask" cx="12" cy="12" r="6.5" fill="black" />
      </mask>
      <g mask={`url(#${maskId})`}><circle className="theme-core" cx="12" cy="12" r="5" fill="currentColor" /></g>
      <g className="theme-rays" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        {Array.from({ length: 8 }, (_, index) => <line key={index} x1="12" y1="2" x2="12" y2="4.4" transform={`rotate(${index * 45} 12 12)`} />)}
      </g>
    </svg>
  </button>;
}
