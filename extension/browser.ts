type Storage = {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (values: Record<string, unknown>) => Promise<void>;
  remove: (key: string) => Promise<void>;
};
type Tab = { url?: string; title?: string };
export const chromium = (globalThis as unknown as { chrome: {
  runtime: { onInstalled: { addListener: (callback: () => void) => void }; getURL: (path: string) => string };
  tabs: { query: (key: { active: boolean; currentWindow: boolean }) => Promise<Tab[]>; create: (options: { url: string }) => Promise<Tab> };
  storage: { local: Storage & { setAccessLevel: (options: { accessLevel: "TRUSTED_CONTEXTS" }) => Promise<void> }; session: Storage };
  action: { openPopup?: () => Promise<void> };
  contextMenus: {
    create: (options: { id: string; title: string; contexts: ["link"] }) => void;
    onClicked: { addListener: (callback: (info: { menuItemId: string | number; linkUrl?: string }) => void) => void };
  };
} }).chrome;
