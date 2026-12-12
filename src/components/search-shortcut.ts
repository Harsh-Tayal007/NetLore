export const searchShortcut = "Alt+/";

export function isSearchShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.repeat || event.isComposing || !event.altKey ||
      event.ctrlKey || event.metaKey || event.shiftKey || (event.key !== "/" && event.code !== "Slash")) return false;

  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable ||
      target.closest("input, textarea, select, [role='textbox'], [role='combobox'], [role='dialog'], [role='menu']"))) return false;

  return !document.querySelector(':is([role="dialog"][data-state="open"], [role="menu"][data-state="open"], :popover-open)');
}
