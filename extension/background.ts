import { chromium } from "./browser.js";

chromium.runtime.onInstalled.addListener(() => {
  void chromium.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  chromium.contextMenus.create({ id:"netlore-save-link", title:"Save link to NetLore", contexts:["link"] });
});
chromium.contextMenus.onClicked.addListener(({ menuItemId, linkUrl }) => {
  if (menuItemId!=="netlore-save-link" || !linkUrl) return;
  void chromium.storage.session.set({ selectedLink:linkUrl }).then(async () => {
    try {
      if (!chromium.action.openPopup) throw new Error("Popup unavailable");
      await chromium.action.openPopup();
    } catch {
      await chromium.tabs.create({ url:chromium.runtime.getURL("popup.html") });
    }
  });
});
