import { getAuthRuntime } from "../../../../../../modules/platform/auth/runtime";
import { renderShareCard } from "../../../../../../modules/sharing/card";
import { cardOptions, shareKey } from "../../../../../../modules/sharing/model";
import { readPublishedShare } from "../../../../../../modules/sharing/published";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const responseHeaders = { "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex" };
const renderLimit = 4;
let activeRenders = 0;

export async function GET(request: Request, { params }: RouteContext<"/api/share/card/[kind]/[key]">) {
  const { kind,key } = await params;
  const target = shareKey(kind,key);
  if (!target) return new Response(null,{ status:404,headers:responseHeaders });
  const options = cardOptions(new URL(request.url).searchParams);
  if (!options) return new Response(null,{ status:400,headers:responseHeaders });
  if (activeRenders >= renderLimit) {
    return new Response(null,{ status:503,headers:{ ...responseHeaders,"Retry-After":"2" } });
  }
  activeRenders += 1;
  try {
    const settings = getAuthRuntime();
    if (!settings) return new Response(null,{ status:503,headers:responseHeaders });
    const record = await readPublishedShare(settings.pool,target);
    if (!record) return new Response(null,{ status:404,headers:responseHeaders });
    const png = await renderShareCard(record,options.layout,options.theme);
    return new Response(new Uint8Array(png),{ headers:{ ...responseHeaders,"Content-Type":"image/png",
      ...(options.download ? { "Content-Disposition":`attachment; filename="netlore-${target.kind}-${target.key}-${options.layout}.png"` } : {}) } });
  } catch {
    return new Response(null,{ status:503,headers:responseHeaders });
  } finally {
    activeRenders -= 1;
  }
}
