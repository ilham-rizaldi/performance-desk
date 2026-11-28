import assert from "node:assert/strict";
import { test } from "node:test";
import worker, { syncScheduled } from "./cloud-sync.mjs";

test("scheduled sync sends only due providers through the private publisher", async t => {
  assert.equal(worker.fetch, undefined);
  const key = "test-only";
  const publisher = "X".repeat(43);
  const env = { GARMIN_API_KEY: key, INTERVALS_API_KEY: key, PERFORMANCE_DESK_PUBLISHER: publisher };
  const hour = Date.UTC(2026, 10, 27, 12);
  const cases = [
    { minute: 0, manual: false, expected: ["garmin", "intervals"] },
    { minute: 15, manual: false, expected: ["intervals"] },
    { minute: 5, manual: false, expected: [] },
    { minute: 5, manual: true, expected: ["garmin", "intervals"] },
  ];
  for (const { minute, manual, expected } of cases) {
    const time = hour + minute * 60000;
    const published = [];
    const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
      assert.equal(options.redirect, "manual");
      const parsed = new URL(url);
      if (parsed.hostname.endsWith(".chatgpt.site")) {
        assert.equal(options.headers.Authorization, "Bearer " + publisher);
        if (parsed.search) return Response.json({ requestedAt: manual ? time - 1000 : 0 });
        const sources = JSON.parse(options.body).sources;
        published.push(...Object.keys(sources));
        return Response.json({ accepted: Object.keys(sources) });
      }
      if (parsed.hostname === "personal.connectapi.garmin.com" && parsed.pathname.endsWith("/token")) {
        assert.equal(options.headers.Authorization, "ApiKey " + key);
        return new Response("mock.jwt.token");
      }
      if (parsed.hostname === "intervals.icu") {
        assert.equal(options.headers.Authorization, "Basic " + btoa("API_KEY:" + key));
      }
      return Response.json([]);
    });
    try {
      await syncScheduled(env, time);
      assert.deepEqual(published, expected);
    } finally {
      fetch.mock.restore();
    }
  }
});
