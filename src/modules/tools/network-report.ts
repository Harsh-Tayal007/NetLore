import { z } from "zod";

export const networkTools = {
  "website-status": { title: "Website status", description: "See the latest reachability check for a published resource." },
  "redirect-checker": { title: "Redirect checker", description: "See which approved hosts responded along a redirect chain." },
  "website-metadata": { title: "Website metadata", description: "Read the page title, description, and media type from the latest check." },
} as const;

export type NetworkTool = keyof typeof networkTools;
export function isNetworkTool(slug: string): slug is NetworkTool {
  return Object.hasOwn(networkTools, slug);
}

export const networkStatus = z.number().int().min(200).max(599);
export const networkLatency = z.number().int().min(0).max(10_000);
export const networkMetadata = z.object({
  contentType: z.string().regex(/^[a-z0-9][a-z0-9.+-]{0,47}\/[a-z0-9][a-z0-9.+-]{0,47}$/).nullable(),
  title: z.string().max(320).nullable(),
  description: z.string().max(720).nullable(),
});
export const networkTrace = z.object({
  stop: z.enum(["complete", "approval_required", "invalid_target", "limit", "loop", "unavailable"]),
  hops: z.array(z.object({
    host: z.string().max(253).regex(/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/).nullable(),
    status: networkStatus,
  })).max(6),
  metadata: networkMetadata.nullable(),
});
export const networkReport = z.object({
  checkedAt: z.iso.datetime({ offset: true }),
  status: networkStatus.nullable(),
  latency: networkLatency.nullable(),
  reason: z.enum(["http", "timeout", "dns_failed", "unreachable", "not_observed"]),
  trace: networkTrace,
});
export type NetworkTrace = z.infer<typeof networkTrace>;
export type NetworkReport = z.infer<typeof networkReport>;
