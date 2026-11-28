import { syncGarmin, syncIntervals } from "./providers.mjs";

const endpoint = "https://performance-desk-report.ilhamngeprint.chatgpt.site/api/starter";
const timeZone = "Asia/Jakarta";
const tick = 5 * 60 * 1000;
const providers = {
  garmin: { read: syncGarmin, secret: "GARMIN_API_KEY", every: 12 },
  intervals: { read: syncIntervals, secret: "INTERVALS_API_KEY", every: 3 },
};
// Workers reject redirect: "error". Manual mode keeps credentials on the original host.
const upstream = (url, options) => globalThis.fetch(url, { ...options, redirect: "manual" });

export async function syncScheduled(env, scheduledTime, request = upstream) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(env.PERFORMANCE_DESK_PUBLISHER ?? "")
    || Object.values(providers).some(({ secret }) => !env[secret])) {
    throw new Error("Private connection setup is incomplete.");
  }
  const headers = { Authorization: "Bearer " + env.PERFORMANCE_DESK_PUBLISHER, "Content-Type": "application/json" };
  const callDashboard = (url, options) => request(url, {
    ...options, headers, redirect: "manual", signal: AbortSignal.timeout(15000),
  });
  const slot = Math.floor(scheduledTime / tick);
  let manual = false;
  try {
    const response = await callDashboard(endpoint + "?sync-request=1");
    if (response.ok) {
      const { requestedAt } = await response.json();
      manual = Number.isSafeInteger(requestedAt) && Math.ceil(requestedAt / tick) === slot;
    } else {
      console.warn("Performance Desk could not check for manual sync requests", response.status);
    }
  } catch (error) {
    console.warn("Performance Desk could not check for manual sync requests", error.name);
  }

  const due = Object.entries(providers).filter(([, provider]) => manual || slot % provider.every === 0);
  const results = await Promise.all(due.map(async ([id, provider]) => {
    try {
      const { wellness, activities, calendar, notices } = await provider.read(
        { kind: "key", value: env[provider.secret] }, new Date(), request, undefined, { timeZone, includeEfforts: false },
      );
      return [id, { syncedAt: Date.now(), data: { wellness, activities, calendar, notices } }];
    } catch (error) {
      console.warn("Performance Desk provider failed", id, Number.isInteger(error.status) ? error.status : "network");
      return null;
    }
  }));
  const ready = results.filter(Boolean);
  if (ready.length) {
    const response = await callDashboard(endpoint, {
      method: "PUT", body: JSON.stringify({ type: "provider-snapshots", sources: Object.fromEntries(ready) }),
    });
    if (!response.ok) throw new Error("Private save returned HTTP " + response.status);
    const { accepted } = await response.json();
    if (!ready.every(([id]) => accepted?.includes(id))) throw new Error("Private save did not confirm both snapshots.");
    console.log("Performance Desk synced", ...ready.map(([id]) => id));
  }
  if (ready.length !== due.length) throw new Error("A provider could not complete the scheduled sync.");
}

export default {
  scheduled(controller, env) {
    return syncScheduled(env, controller.scheduledTime);
  },
};
