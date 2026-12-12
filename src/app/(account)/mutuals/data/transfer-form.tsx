"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "../../../../components/ui/button";
import { runMutualImport } from "../../../mutual-actions";

export function ImportMutuals() {
  const [file, setFile] = useState<File>();
  const [state, action, pending] = useActionState(runMutualImport, {});
  function send(mode: string) {
    if (!file) return;
    const data = new FormData();
    data.set("file",file);
    data.set("mode",mode);
    if (state.digest) data.set("digest",state.digest);
    startTransition(() => action(data));
  }
  return <div className="grid gap-2">
    <label className="grid gap-1">JSON file<input type="file" accept=".json,application/json" onChange={(event) => setFile(event.target.files?.[0])} /></label>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!file || pending} onClick={() => send("preview")}>Validate and preview</Button>
      {state.receipt && !state.applied && <Button kind="primary" disabled={!file || pending || !state.receipt.newContacts}
        onClick={() => send("apply")}>Import new contacts</Button>}
    </div>
    {pending && <p role="status">Checking the archive…</p>}
    {state.error && <p role="alert" className="text-bad">{state.error}</p>}
    {state.receipt && <p role="status">{state.applied ? "Imported" : "Ready to import"} {state.receipt.newContacts} contacts.
      {" "}{state.receipt.existingContacts} existing contacts kept.
      {" "}{state.receipt.omittedReferences} unavailable references {state.applied ? "omitted" : "to omit"}.</p>}
  </div>;
}
