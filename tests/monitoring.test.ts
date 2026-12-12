import { expect, test } from "vitest";
import { readMeasurement } from "../worker/monitor";

test("a remote rate limit is an observation, while an IPC rate limit is a worker failure", () => {
  expect(readMeasurement(200, JSON.stringify({ ok: true, status: 429, redirects: 0, elapsedMs: 90 })))
    .toEqual({ status: 429, latency: 90, reason: "http" });
  expect(() => readMeasurement(429, '{"ok":false,"code":"rate_limited"}')).toThrow("Fetch service unavailable");
});

test("the monitoring client rejects replies from a redirect-following or malformed transport", () => {
  expect(() => readMeasurement(200, '{"ok":true,"status":200,"redirects":1,"elapsedMs":8}')).toThrow("Invalid fetch reply");
  expect(() => readMeasurement(200, '{"ok":true,"status":200,"redirects":0,"elapsedMs":-1}')).toThrow("Invalid fetch reply");
});
