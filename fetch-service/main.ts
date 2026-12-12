import { statSync } from "node:fs";
import { observeSocket } from "./contract";
import { createObserver } from "./observe";
import { publicAddress, targetUrl } from "./policy";
import { createFetchServer } from "./service";
import { createResolver, openPinned } from "./transport";

function inDedicatedNamespace() {
  if (process.platform !== "linux" || !process.getuid?.() || process.env.NETLORE_FETCH_EGRESS_VERIFIED !== "1") return false;
  try {
    const configured = statSync("/run/netns/netlore-fetch", { bigint: true });
    const actual = statSync("/proc/self/ns/net", { bigint: true });
    return configured.dev === actual.dev && configured.ino === actual.ino;
  } catch {
    return false;
  }
}

function operatorContact(value: string) {
  try {
    const url = targetUrl(value);
    return url.protocol === "https:" && !url.search && !/[()#]/.test(value) && url.href.length <= 256 ? url.href : null;
  } catch {
    return null;
  }
}

function approvedResolver(address: string) {
  try { return publicAddress(address).family === 4; }
  catch { return false; }
}

const token = process.env.NETLORE_FETCH_TOKEN ?? "";
const nameserver = process.env.NETLORE_FETCH_DNS ?? "";
const contact = operatorContact(process.env.NETLORE_FETCH_CONTACT ?? "");
if (!inDedicatedNamespace() || !/^[a-f0-9]{64}$/.test(token) || !approvedResolver(nameserver) || !contact) {
  process.stderr.write("NetLore fetch service disabled: verified isolation and service configuration are required.\n");
  process.exitCode = 1;
} else {
  process.umask(0o007);
  const observe = createObserver({
    resolve: createResolver(nameserver),
    open: (target, pin, signal) => openPinned(target, pin, signal, contact),
  });
  const server = createFetchServer(token, observe);
  server.on("error", () => {
    process.stderr.write("NetLore fetch service could not bind its internal socket.\n");
    process.exitCode = 1;
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => server.close());
  }
  server.listen(observeSocket);
}
