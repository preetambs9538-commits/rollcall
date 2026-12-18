import { createHash, createHmac, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { parseCourses } from "../src/data.ts";
import { semester } from "../src/semesters.ts";

function secure(raw?: string) {
  const url = new URL(raw || "");
  if (url.protocol !== "https:" || url.username || url.password || url.hash)
    throw Error();
  return url;
}
function config() {
  const e = process.env;
  if (!e.COLLEGE_CLIENT_ID || !e.COLLEGE_CLIENT_SECRET) throw Error();
  return {
    origin: secure(e.ROLLCALL_ORIGIN).origin,
    authorize: secure(e.COLLEGE_AUTHORIZE_URL),
    token: secure(e.COLLEGE_TOKEN_URL),
    attendance: secure(e.COLLEGE_ATTENDANCE_URL),
    id: e.COLLEGE_CLIENT_ID,
    secret: e.COLLEGE_CLIENT_SECRET,
  };
}
const cookie = "__Host-rollcall";
const attrs = "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=";
export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/json");
  res.setHeader("X-Content-Type-Options", "nosniff");
  function send(status: number, data: unknown) {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  }
  let c;
  try {
    c = config();
  } catch {
    return send(503, { error: "unconfigured" });
  }
  if (
    req.method !== "POST" ||
    req.headers.origin !== c.origin ||
    req.headers["content-type"] !== "application/json"
  )
    return send(403, { error: "request" });
  const body = req.body as Record<string, unknown>;
  const redirect_uri = c.origin + "/";
  const digest = (s: string) =>
    createHmac("sha256", c.secret).update(s).digest("base64url");
  try {
    if (body.action === "start") {
      const term = semester(body.term);
      const nonce = randomBytes(32).toString("base64url");
      const transaction = [nonce, term, Date.now()].join(".");
      const state = digest("state:" + transaction);
      const challenge = createHash("sha256")
        .update(digest("pkce:" + transaction))
        .digest("base64url");
      const params = {
        client_id: c.id,
        redirect_uri,
        response_type: "code",
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
        scope: process.env.COLLEGE_SCOPE || "attendance.read",
      };
      for (const [k, v] of Object.entries(params))
        c.authorize.searchParams.set(k, v);
      res.setHeader("Set-Cookie", cookie + "=" + transaction + attrs + "180");
      return send(200, { url: c.authorize.href });
    }
    const transaction =
      req.headers.cookie
        ?.split(/; */)
        .find((v) => v.startsWith(cookie + "="))
        ?.slice(cookie.length + 1) || "";
    res.setHeader("Set-Cookie", cookie + "=" + attrs + "0");
    const [, selected, time] = transaction.split(".");
    const age = Date.now() - Number(time);
    if (
      body.action !== "finish" ||
      !transaction ||
      !(age >= 0 && age < 180000) ||
      body.state !== digest("state:" + transaction) ||
      typeof body.code !== "string" ||
      !body.code ||
      body.code.length > 4096
    )
      return send(400, { error: "invalid_session" });
    const term = semester(selected);
    const options = {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    } as const;
    const token = await fetch(c.token, {
      ...options,
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: body.code,
        client_id: c.id,
        client_secret: c.secret,
        redirect_uri,
        code_verifier: digest("pkce:" + transaction),
      }),
    });
    if (!token.ok) throw Error();
    const { access_token } = await token.json();
    if (typeof access_token !== "string" || !access_token) throw Error();
    c.attendance.searchParams.set("semester_type", term);
    c.attendance.searchParams.set("slot_year", "2026-27");
    const result = await fetch(c.attendance, {
      ...options,
      headers: {
        Authorization: "Bearer " + access_token,
        Accept: "application/json",
      },
    });
    if (!result.ok) throw Error();
    const courses = parseCourses(await result.json());
    return send(200, { term, courses });
  } catch {
    return send(502, { error: "sync_failed" });
  }
}
