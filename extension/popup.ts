import { chromium } from "./browser.js";
import { origin } from "./config.js";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = byId("status");
const form = byId<HTMLFormElement>("save");
const title = byId<HTMLInputElement>("title");
const shownUrl = byId("url");
const picker = byId<HTMLSelectElement>("collection");
const connect = byId<HTMLButtonElement>("connect");
const complete = byId<HTMLButtonElement>("complete");
const saveButton = byId<HTMLButtonElement>("submit");
const destination = byId<HTMLAnchorElement>("library");
let url = "";
let token = "";

type ApiResponse = { token?: string; collections?: { id: string; title: string }[]; saved?: boolean; id?: string; error?: string };
async function call(body: object) {
  const result = await fetch(origin+"/api/extension",{
    method:"POST", credentials:"omit", redirect:"error", cache:"no-store",
    headers:{ "Content-Type":"application/json", ...(token ? { Authorization:"Bearer "+token } : {}) },
    body:JSON.stringify(body),
  });
  return await result.json() as ApiResponse;
}

async function refreshCollections() {
  const response = await call({ operation:"collections" });
  if (!response.collections) {
    if (response.error==="reconnect") {
      token="";
      await chromium.storage.local.remove("credential");
    }
    status.textContent = response.error==="reconnect" ? "Connect your NetLore account again." : "Collections are unavailable.";
    return;
  }
  picker.replaceChildren(new Option("Inbox",""),...response.collections.map(({ id,title }) => new Option(title,id)));
  form.hidden=!url;
  connect.hidden=true;
  complete.hidden=true;
  status.textContent = url ? "Connected" : "This page can’t be saved. Open a regular website.";
}

connect.addEventListener("click",async () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const verifier = btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
  const challenge = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2,"0")).join("");
  await chromium.storage.session.set({ verifier });
  await chromium.tabs.create({ url:origin+"/account/extensions?challenge="+challenge });
});
complete.addEventListener("click",async () => {
  complete.disabled=true;
  try {
    const { verifier } = await chromium.storage.session.get("verifier");
    if (typeof verifier!=="string") { status.textContent="Start a new connection first."; return; }
    const result = await call({ operation:"exchange",verifier });
    if (!result.token) { status.textContent="Approval is pending or expired. Approve in NetLore or start a new connection."; return; }
    token=result.token;
    await chromium.storage.local.set({ credential:token });
    await chromium.storage.session.remove("verifier");
    await refreshCollections();
  } catch { status.textContent="Unable to reach NetLore."; }
  finally { complete.disabled=false; }
});
form.addEventListener("submit",async (event) => {
  event.preventDefault();
  saveButton.disabled=true;
  try {
    const values = new FormData(form);
    const response = await call({ operation:"save",url,title:title.value, note:values.get("note"),
      collectionId:picker.value, tags:values.get("tags") });
    if (response.saved) {
      status.textContent="Saved to your Library.";
      if (response.id) {
        destination.href=origin+"/library?"+new URLSearchParams({ bookmark:response.id });
        destination.textContent="Open saved bookmark";
      }
    } else if (response.error==="reconnect") {
      form.hidden=true;
      connect.hidden=false;
      complete.hidden=false;
      token="";
      await chromium.storage.local.remove("credential");
      status.textContent="Connect your NetLore account again.";
    } else status.textContent = response.error==="duplicate" ? "This link is already in your Library."
      : response.error==="missing" ? "That collection is unavailable. Reopen this popup." : "The bookmark could not be saved.";
  } catch { status.textContent="Unable to reach NetLore."; }
  finally { saveButton.disabled=false; }
});

async function initialize() {
  destination.href=origin+"/library";
  const [{ credential }, { selectedLink }, [tab]] = await Promise.all([
    chromium.storage.local.get("credential"), chromium.storage.session.get("selectedLink"),
    chromium.tabs.query({ active:true,currentWindow:true }),
  ]);
  if (typeof selectedLink==="string") await chromium.storage.session.remove("selectedLink");
  const current = typeof selectedLink==="string" ? selectedLink : tab?.url ?? "";
  url=/^https?:\/\//i.test(current) ? current : "";
  title.value=typeof selectedLink==="string" ? "" : (tab?.title ?? "").slice(0,300);
  shownUrl.textContent=url || "Unsupported page";
  if (typeof credential==="string") { token=credential; await refreshCollections(); }
}
void initialize().catch(() => { status.textContent="Unable to reach NetLore."; });
