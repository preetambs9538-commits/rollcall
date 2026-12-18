import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import handler from "../api/college.ts";
const origin = "https://planner.example";
const env = {
  ROLLCALL_ORIGIN: origin,
  COLLEGE_CLIENT_ID: "client",
  COLLEGE_CLIENT_SECRET: "test-only",
  COLLEGE_AUTHORIZE_URL: "https://auth.example/start",
  COLLEGE_TOKEN_URL: "https://auth.example/token",
  COLLEGE_ATTENDANCE_URL: "https://campus.example/courses",
};
async function post(body, cookie = "", from = origin) {
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(v) {
      this.data = JSON.parse(v);
    },
  };
  await handler(
    {
      method: "POST",
      body,
      headers: { origin: from, cookie, "content-type": "application/json" },
    },
    res,
  );
  assert.match(res.headers["Cache-Control"], /no-store/);
  return res;
}
const start = { action: "start", term: "WINTER" };
test("Missing or HTTP provider is disabled", async () => {
  Object.assign(process.env, env, { COLLEGE_CLIENT_ID: "" });
  assert.equal((await post(start)).statusCode, 503);
  Object.assign(process.env, env, {
    COLLEGE_TOKEN_URL: "http://auth.example/token",
  });
  assert.equal((await post(start)).statusCode, 503);
});
test("Reject other origins, a wrong state and expired sign-in before network access", async (t) => {
  Object.assign(process.env, env);
  const network = t.mock.method(globalThis, "fetch", () => {
    throw Error();
  });
  assert.equal(
    (await post(start, "", "https://other.example")).statusCode,
    403,
  );
  const response = await post(start);
  const cookie = response.headers["Set-Cookie"].split(";")[0];
  const state = new URL(response.data.url).searchParams.get("state");
  const body = { action: "finish", code: "once", state };
  assert.equal(
    (await post({ ...body, state: "wrong" }, cookie)).statusCode,
    400,
  );
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 181000);
  assert.equal((await post(body, cookie)).statusCode, 400);
  assert.equal(network.mock.callCount(), 0);
});
test("PKCE login returns normalized attendance without credentials", async (t) => {
  Object.assign(process.env, env);
  const response = await post(start);
  const cookie = response.headers["Set-Cookie"];
  assert.match(cookie, /HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=180/);
  const query = new URL(response.data.url).searchParams;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.redirect, "error");
    if (url.href === env.COLLEGE_TOKEN_URL) {
      assert.equal(
        createHash("sha256")
          .update(opts.body.get("code_verifier"))
          .digest("base64url"),
        query.get("code_challenge"),
      );
      return Response.json({ access_token: "private" });
    }
    assert.equal(url.searchParams.get("semester_type"), "WINTER");
    assert.equal(opts.headers.Authorization, "Bearer private");
    return Response.json([
      { code: "X", name: "Y", a: 1, h: 2, secret: "private" },
    ]);
  });
  const result = await post(
    { action: "finish", state: query.get("state"), code: "once" },
    cookie.split(";")[0],
  );
  assert.equal(result.statusCode, 200);
  assert.match(result.headers["Set-Cookie"], /Max-Age=0/);
  assert.equal(result.data.courses[0].a, 1);
  assert.doesNotMatch(JSON.stringify(result.data), /private/);
});
