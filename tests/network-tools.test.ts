import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { inspectNetwork } from "../worker/monitor";

const origin = "https://resource.example.org/";
const destination = "https://next.example.org/resource?token=private";
const fingerprint = (url: string) => createHash("sha256").update(url).digest("hex");
const approval = { resource_id: "c37240fe-2a56-4ed4-bd55-a62767f4f9f0", revision: 1, approved_at: "2026-12-03T10:00:00Z" };

function response(status: number, inspection: object) {
  return { status: 200, body: JSON.stringify({ ok: true, status, redirects: 0, elapsedMs: 30, inspection }) };
}

test("a redirect requires exact approval and keeps the monitoring status on the originating response", async () => {
  const metadata = { contentType: "text/html", title: "Public title", description: null };
  const key = fingerprint(destination);
  const observe = vi.fn<(url: string, budget?: AbortSignal) => Promise<ReturnType<typeof response>>>()
    .mockResolvedValueOnce(response(302, { redirectKey: key }))
    .mockResolvedValueOnce(response(200, metadata));
  const approve = vi.fn().mockResolvedValueOnce({ url: destination, ...approval });
  const { trace, measurement, destinationApprovals } = await inspectNetwork(origin, observe, approve);
  expect(approve).toHaveBeenCalledExactlyOnceWith(key);
  expect(observe).toHaveBeenNthCalledWith(2, destination, expect.any(AbortSignal));
  expect(trace).toEqual({
    stop: "complete", metadata, hops: [{ host: "resource.example.org", status: 302 }, { host: "next.example.org", status: 200 }],
  });
  expect(measurement).toEqual({ status: 302, latency: 30, reason: "http" });
  expect(destinationApprovals).toEqual([approval]);
});

test.each([
  [null, "invalid_target"],
  [fingerprint(destination), "approval_required"],
  [fingerprint(origin), "loop"],
] as const)("a stopped redirect records only the observed host and status", async (redirectKey, stop) => {
  const observe = vi.fn().mockResolvedValue(response(307, { redirectKey }));
  const approve = vi.fn().mockResolvedValue(null);
  const { trace } = await inspectNetwork(origin, observe, approve);
  expect(observe).toHaveBeenCalledTimes(1);
  expect(trace).toEqual({ stop, metadata: null, hops: [{ host: "resource.example.org", status: 307 }] });
});

test("an approved trace still stops after five redirects", async () => {
  const destinations = Array.from({ length: 7 }, (_, i) => `https://approved-${i}.example.org/`);
  const lookup = new Map(destinations.map((url) => [fingerprint(url), url]));
  const observe = vi.fn(async (url: string) => response(302, {
    redirectKey: fingerprint(destinations[url === origin ? 0 : destinations.indexOf(url) + 1]),
  }));
  const approve = vi.fn(async (key: string) => {
    const url = lookup.get(key);
    return url ? { url, ...approval } : null;
  });
  const { trace, destinationApprovals } = await inspectNetwork(origin, observe, approve);
  expect(trace.stop).toBe("limit");
  expect(observe).toHaveBeenCalledTimes(6);
  expect(approve).toHaveBeenCalledTimes(5);
  expect(destinationApprovals).toHaveLength(5);
});

test("a mismatched destination or unobserved hop contributes no approval to the report", async () => {
  const redirect = response(302, { redirectKey: fingerprint(destination) });
  const observe = vi.fn().mockResolvedValueOnce(redirect);
  const mismatched = await inspectNetwork(origin, observe, async () => ({ url: origin, ...approval }));
  expect(mismatched.destinationApprovals).toEqual([]);
  expect(observe).toHaveBeenCalledTimes(1);

  observe.mockReset().mockResolvedValueOnce(redirect).mockRejectedValueOnce(new Error("IPC timeout"));
  const unobserved = await inspectNetwork(origin, observe, async () => ({ url: destination, ...approval }));
  expect(unobserved.trace).toMatchObject({ stop: "unavailable", hops: [{ host: "resource.example.org", status: 302 }] });
  expect(unobserved.destinationApprovals).toEqual([]);
});
