"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export function usePwaInstall() {
  const [available,setAvailable] = useState<Prompt>();
  useEffect(() => {
    function capture(event: Event) {
      event.preventDefault();
      setAvailable(event as Prompt);
    }
    function clear() { setAvailable(undefined); }
    window.addEventListener("beforeinstallprompt",capture);
    window.addEventListener("appinstalled",clear);
    if (process.env.NODE_ENV==="production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/netlore-sw.js").catch(() => undefined);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt",capture);
      window.removeEventListener("appinstalled",clear);
    };
  },[]);
  return available ? async () => {
    setAvailable(undefined);
    try { await available.prompt(); await available.userChoice; } catch { /* The browser owns the prompt lifecycle. */ }
  } : undefined;
}

export function InstallApp({ install }: { install: ReturnType<typeof usePwaInstall> }) {
  return install ? <Button kind="ghost" onClick={install}>Install NetLore</Button> : null;
}
