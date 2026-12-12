"use client";

import { useSyncExternalStore } from "react";

const changeEvent = "netlore-library-sidebar-change";
const widthKey = "netlore-library-sidebar-width";
const defaultWidth = 232;
export const minimumRailWidth = 172;
export const maximumRailWidth = 320;
let temporaryWidth = defaultWidth;
let expandedSnapshot = "";

function subscribe(changed: () => void) {
  window.addEventListener(changeEvent, changed);
  window.addEventListener("storage", changed);
  return () => {
    window.removeEventListener(changeEvent, changed);
    window.removeEventListener("storage", changed);
  };
}

export function clampRailWidth(value: number) {
  return Number.isFinite(value) ? Math.max(minimumRailWidth, Math.min(maximumRailWidth, Math.round(value))) : defaultWidth;
}

function readRailWidth() {
  try {
    const value = localStorage.getItem(widthKey);
    return value ? clampRailWidth(Number(value)) : temporaryWidth;
  } catch { return temporaryWidth; }
}

export function rememberRailWidth(value: number) {
  temporaryWidth = clampRailWidth(value);
  try { localStorage.setItem(widthKey, String(temporaryWidth)); } catch { /* Keep the width for this tab. */ }
  window.dispatchEvent(new Event(changeEvent));
}

export const useRailWidth = () => useSyncExternalStore(subscribe, readRailWidth, () => defaultWidth);
export const useExpandedFolders = () => useSyncExternalStore(subscribe, () => expandedSnapshot, () => "");

export function rememberFolderExpansion(id: string, open: boolean) {
  const ids = new Set(expandedSnapshot.split(" ").filter(Boolean));
  if (open) ids.add(id);
  else ids.delete(id);
  const next = Array.from(ids).slice(-256).join(" ");
  if (expandedSnapshot === next) return;
  expandedSnapshot = next;
  window.dispatchEvent(new Event(changeEvent));
}
