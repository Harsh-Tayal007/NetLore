import { execFileSync } from "node:child_process";
import console from "node:console";
import { copyFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const option = process.argv[2] ?? "http://127.0.0.1:3000";
const url = new URL(option);
if (url.origin !== option || url.username || url.password ||
    !(url.protocol==="https:" || url.protocol==="http:" && url.hostname==="127.0.0.1")) {
  throw new Error("Use an exact HTTPS origin or http://127.0.0.1:<port> for local development.");
}
const root = new URL("../",import.meta.url);
const out = new URL("out/extension/",root);
execFileSync(process.execPath,[fileURLToPath(new URL("node_modules/typescript/bin/tsc",root)),"-p","extension/tsconfig.json"],
  { cwd:fileURLToPath(root),stdio:"inherit" });
const manifest = {
  manifest_version:3, name:"NetLore Save", version:"0.1.0",
  description:"Save the active page or a selected link to your NetLore Library.",
  permissions:["activeTab","storage","contextMenus"],
  host_permissions:[`${url.protocol}//${url.hostname}/*`],
  background:{ service_worker:"background.js",type:"module" },
  action:{ default_title:"Save to NetLore",default_popup:"popup.html" },
  icons:{ 32:"icon.png" },
};
await Promise.all([
  writeFile(new URL("manifest.json",out),JSON.stringify(manifest,null,2)+"\n"),
  writeFile(new URL("config.js",out),"export const origin = "+JSON.stringify(url.origin)+";\n"),
  copyFile(new URL("extension/popup.html",root),new URL("popup.html",out)),
  copyFile(new URL("extension/popup.css",root),new URL("popup.css",out)),
  ...["wordmark-light.svg", "wordmark-dark.svg"].map((file) =>
    copyFile(new URL("public/branding/" + file,root),new URL(file,out))),
  copyFile(new URL("public/pwa/icon-32.png",root),new URL("icon.png",out)),
]);
console.log("Built unpacked NetLore extension at out/extension.");
