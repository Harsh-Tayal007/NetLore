import { createHash } from "node:crypto";
import { z } from "zod";
import { authError, authUnavailable } from "../platform/auth/requests";
import type { getAuthRuntime } from "../platform/auth/runtime";
import { decodeTransfer, duplicatePolicy, transferMiB, transferFormat } from "./transfer-data";
import { ExportLimit, parseTransfer, serializeTransfer } from "./transfer-formats";
import { commitImport, exportLibrary, previewImport, TransferConflict } from "./transfer-repository";

type Runtime = ReturnType<typeof getAuthRuntime>;
const privateHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const contentTypes = { json: "application/json", html: "text/html", csv: "text/csv" };

async function readUpload(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > transferMiB() * 1024 * 1024) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function handleImport(request: Request, runtime: Runtime) {
  if (!runtime) return authUnavailable();
  if (request.headers.get("origin") !== runtime.origin) return authError(403, "INVALID_ORIGIN", "Open the import form on NetLore.");
  try {
    const session = await runtime.auth.api.getSession({ headers: request.headers });
    if (!session) return authError(401, "LOGIN_REQUIRED", "Sign in to import into your library.");
    const format = transferFormat.safeParse(request.headers.get("x-netlore-format"));
    const policy = duplicatePolicy.safeParse(request.headers.get("x-netlore-policy") ?? "skip");
    const key = z.uuid().nullable().safeParse(request.headers.get("x-netlore-import-key"));
    if (!format.success || !policy.success || !key.success) return authError(400, "INVALID_IMPORT_OPTIONS", "Choose a supported format and duplicate policy.");
    if (request.headers.get("content-type") !== "application/octet-stream") return authError(415, "INVALID_CONTENT_TYPE", "Send a bookmark file.");
    const sizeError = () => authError(413, "FILE_TOO_LARGE", `Files must be at most ${transferMiB()} MiB.`);
    if (Number(request.headers.get("content-length")) > transferMiB() * 1024 * 1024) return sizeError();
    const bytes = await readUpload(request).catch(() => undefined);
    if (bytes === null) return sizeError();
    const source = bytes && decodeTransfer(bytes);
    if (!bytes || source == null) return authError(422, "INVALID_FILE", "Use a readable UTF-8 file.");
    const { bundle, rows, errors, issues } = parseTransfer(source, format.data);
    if (!bundle) return Response.json({ rows, errors, issues }, { status: 422, headers: privateHeaders });
    const input = { hash: createHash("sha256").update(bytes).digest(), format: format.data, policy: policy.data, bundle };
    const result = key.data ? await commitImport(runtime.db, session.user.id, key.data, input) : await previewImport(runtime.db, session.user.id, input);
    return Response.json(result, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof TransferConflict) return authError(409, "IMPORT_CONFLICT", error.message);
    return authError(503, "IMPORT_UNAVAILABLE", "Your library import is temporarily unavailable. You can retry the current preview.");
  }
}

export async function handleExport(request: Request, runtime: Runtime) {
  if (!runtime) return authUnavailable();
  try {
    const session = await runtime.auth.api.getSession({ headers: request.headers });
    if (!session) return authError(401, "LOGIN_REQUIRED", "Sign in to export your library.");
    const format = transferFormat.safeParse(new URL(request.url).searchParams.get("format") ?? "json");
    if (!format.success) return authError(400, "INVALID_FORMAT", "Choose JSON, CSV, or HTML.");
    const bundle = await exportLibrary(runtime.db, session.user.id, format.data);
    const source = serializeTransfer(bundle, format.data);
    if (Buffer.byteLength(source) > transferMiB() * 1024 * 1024) throw new ExportLimit(`The output exceeds ${transferMiB()} MiB.`);
    return new Response(source, { headers: {
      ...privateHeaders, "Content-Type": `${contentTypes[format.data]}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="netlore-bookmarks.${format.data}"`,
    } });
  } catch (error) {
    if (error instanceof ExportLimit) return authError(413, "EXPORT_TOO_LARGE", error.message);
    if (error instanceof TransferConflict) return authError(422, "EXPORT_LIMIT", error.message);
    return authError(503, "EXPORT_UNAVAILABLE", "Your library export is temporarily unavailable.");
  }
}
