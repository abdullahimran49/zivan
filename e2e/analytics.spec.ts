import { expect, test } from "@playwright/test";

/**
 * The visit-log endpoint is public, so it is tested as an attacker would use it. Test browsers
 * call themselves "HeadlessChrome" and are skipped as bots, so these requests send a normal
 * browser's user agent.
 */

const ua = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const json = { "content-type": "application/json", "user-agent": ua };
const sameSite = { ...json, "sec-fetch-site": "same-origin" };
const view = { type: "page_view", path: "/silver", entry: true, utmSource: "ig" };

test("the visit log accepts the shop's own pages and refuses everything else", async ({ request, baseURL }) => {
  const post = (headers: Record<string, string>, data: unknown) => request.post("/api/events", { headers, data: typeof data === "string" ? data : JSON.stringify(data) });

  // Only our own pages may write: other sites and scripts without an origin are refused.
  expect((await post({ ...json, "sec-fetch-site": "cross-site" }, view)).status()).toBe(403);
  expect((await post({ ...json, origin: "https://evil.example" }, view)).status()).toBe(403);
  expect((await post(json, view)).status()).toBe(403);

  // Bad input is dropped, including events only the server may record.
  expect((await post(sameSite, "{not json")).status()).toBe(400);
  expect((await post(sameSite, { type: "order_placed", path: "/" })).status()).toBe(400);
  expect((await post(sameSite, { type: "page_view", path: "/admin/orders" })).status()).toBe(400);
  expect((await post(sameSite, { type: "product_view", path: "/p", productId: "1; DROP TABLE x" })).status()).toBe(400);
  expect((await post(sameSite, { ...view, referrer: "x".repeat(4000) })).status()).toBe(413);
  expect((await request.post("/api/events", { headers: { ...sameSite, "content-type": "text/plain" }, data: JSON.stringify(view) })).status()).toBe(415);

  // Opted out: nothing recorded and no cookie.
  const gpc = await post({ ...sameSite, "sec-gpc": "1" }, view);
  expect(gpc.status()).toBe(204);
  expect(gpc.headers()["set-cookie"]).toBeUndefined();

  // A real view: an anonymous, HttpOnly visitor cookie, and nothing in the reply.
  const ok = await post({ ...sameSite, origin: new URL(baseURL!).origin }, view);
  expect(ok.status()).toBe(204);
  expect(await ok.text()).toBe("");
  expect(ok.headers()["set-cookie"]).toMatch(/^zv_vid=[A-Za-z0-9_-]{22}; Path=\/; Expires=[^;]+; Max-Age=31536000; Secure; HttpOnly; SameSite=lax$/); // production build: Secure
});

test("one visitor cannot flood the visit log", async ({ request }) => {
  const headers = { ...sameSite, cookie: `zv_vid=${"F".repeat(22)}` };
  const statuses = await Promise.all(Array.from({ length: 70 }, () => request.post("/api/events", { headers, data: JSON.stringify({ type: "page_view", path: "/" }) }).then((r) => r.status())));
  expect(statuses.filter((s) => s === 204).length).toBeLessThanOrEqual(60);
  expect(statuses).toContain(429);
});
