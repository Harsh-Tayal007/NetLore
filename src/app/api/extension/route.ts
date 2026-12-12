import { extensionOperation, extensionOrigin, exchangeAccess, extensionOwner } from "../../../modules/extension/access";
import { collectionChoices } from "../../../modules/library/organization";
import { saveBookmark } from "../../../modules/library/repository";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";
import { normalizePrivateUrl } from "../../../shared/private-url";

const bodyLimit = 32768;
function allowed(request: Request) {
  const origin = extensionOrigin.safeParse(process.env.NETLORE_EXTENSION_ORIGIN).data;
  return origin && request.headers.get("origin")===origin ? origin : undefined;
}
function response(origin: string | undefined, status: number, data?: object) {
  const headers = new Headers({ "Cache-Control": "private, no-store", Vary: "Origin" });
  if (origin) headers.set("Access-Control-Allow-Origin",origin);
  if (status===204) {
    headers.set("Access-Control-Allow-Methods","POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers","Authorization, Content-Type");
    return new Response(null,{ status,headers });
  }
  return Response.json(data ?? { error: "denied" },{ status,headers });
}
export function OPTIONS(request: Request) {
  const origin = allowed(request);
  return response(origin,origin ? 204 : 403);
}

async function payload(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return;
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done,value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size>bodyLimit) { await reader.cancel(); return; }
      parts.push(value);
    }
    return extensionOperation.safeParse(JSON.parse(new TextDecoder("utf-8",{ fatal:true }).decode(Buffer.concat(parts)))).data;
  } catch { return; }
  finally { reader.releaseLock(); }
}

export async function POST(request: Request) {
  const origin = allowed(request);
  if (!origin) return response(undefined,403);
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()!=="application/json") {
    return response(origin,415,{ error:"invalid" });
  }
  const data = await payload(request);
  if (!data) return response(origin,400,{ error:"invalid" });
  const runtime = getAuthRuntime();
  if (!runtime) return response(origin,503,{ error:"unavailable" });
  try {
    if (data.operation==="exchange") {
      const token = await exchangeAccess(runtime.pool,data.verifier);
      return token ? response(origin,200,{ token }) : response(origin,409,{ error:"pending" });
    }
    const owner = await extensionOwner(runtime.pool,request.headers.get("authorization"));
    if (!owner) return response(origin,401,{ error:"reconnect" });
    if (data.operation==="collections") {
      return response(origin,200,{ collections:await collectionChoices(runtime.db,owner) });
    }
    const url = normalizePrivateUrl(data.url);
    if (!url) return response(origin,400,{ error:"invalid_url" });
    const result = await saveBookmark(runtime.db,owner,{ ...data,...url });
    if (result.outcome==="saved") return response(origin,201,{ saved:true, id:result.revision.id });
    return response(origin,409,{ error: result.outcome });
  } catch { return response(origin,503,{ error:"unavailable" }); }
}
