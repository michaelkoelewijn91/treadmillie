// Strava connection and upload, for "Share to Strava" on the recap screen.
//
// OAuth: GET /api/strava/connect sends the browser (a popup) to Strava's
// consent page; Strava redirects back to GET /api/strava/callback, which swaps
// the code for tokens. The tokens never reach the page's JavaScript: they live
// in an HttpOnly, Secure cookie, encrypted (AES-GCM) with a key derived from
// STRAVA_CLIENT_SECRET. When the 6-hour access token runs out, the Worker uses
// the refresh token to get a new pair and rewrites the cookie.
//
// Upload: POST /api/strava/upload takes the activity file from the page and
// forwards it to Strava's uploads endpoint as a VirtualRun; GET
// /api/strava/upload/:id reports processing status.
// Docs: https://developers.strava.com/docs/authentication/ and /docs/uploads/

const STRAVA = "https://www.strava.com";
// Strava announced https://api-v3.strava.com as the new API host from
// 4 January 2027; the current host keeps working until they retire it.
const API = `${STRAVA}/api/v3`;
const SCOPE = "activity:write";

const TOKEN_COOKIE = "__Host-strava";
const STATE_COOKIE = "__Host-strava_state";
const YEAR_S = 60 * 60 * 24 * 365;
/** refresh the access token when it has less than this left */
const REFRESH_MARGIN_S = 5 * 60;
/** largest activity file we pass on (a gzipped TCX of a long run is well under 1 MB) */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Secrets: `wrangler secret put STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` (and .dev.vars locally). */
export type StravaSecrets = { STRAVA_CLIENT_ID?: string; STRAVA_CLIENT_SECRET?: string };

interface Tokens {
  access: string;
  refresh: string;
  /** access token expiry, seconds since the epoch */
  expiresAt: number;
  athleteId?: number;
  athleteName?: string;
}

export class StravaError extends Error {
  constructor(
    message: string,
    public status = 502,
    /** the page should ask to connect Strava again */
    public reconnect = false,
  ) {
    super(message);
  }
}

/** Handles /api/strava/*. Returns null for other paths. */
export async function handleStrava(request: Request, env: StravaSecrets): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/strava/")) return null;
  const path = url.pathname.slice("/api/strava".length);

  const clientId = env.STRAVA_CLIENT_ID?.trim();
  const secret = env.STRAVA_CLIENT_SECRET?.trim();
  const configured = !!(clientId && secret);

  try {
    if (path === "/status" && request.method === "GET") {
      if (!configured) return Response.json({ configured: false, connected: false });
      const tokens = await readTokens(request, secret!);
      return Response.json({
        configured: true,
        connected: !!tokens,
        athlete: tokens?.athleteName ?? null,
      });
    }

    if (!configured) {
      throw new StravaError(
        "Strava isn't set up yet: the server has no STRAVA_CLIENT_ID or STRAVA_CLIENT_SECRET.",
        503,
      );
    }

    if (path === "/connect" && request.method === "GET") return connect(url, clientId!);
    if (path === "/callback" && request.method === "GET") return await callback(request, url, clientId!, secret!);

    // everything below changes state or uses the tokens: same-origin requests only
    if (request.method !== "GET") checkOrigin(request, url);

    if (path === "/disconnect" && request.method === "POST") {
      return new Response(null, { status: 204, headers: { "Set-Cookie": clearCookie(TOKEN_COOKIE) } });
    }

    if (path === "/upload" && request.method === "POST") {
      return await withTokens(request, clientId!, secret!, (access) => upload(request, access));
    }

    const m = path.match(/^\/upload\/(\d{1,20})$/);
    if (m && request.method === "GET") {
      return await withTokens(request, clientId!, secret!, (access) => uploadStatus(m[1], access));
    }

    return Response.json({ error: "Not found" }, { status: 404 });
  } catch (err) {
    return errorResponse(err);
  }
}

function errorResponse(err: unknown): Response {
  if (err instanceof StravaError) {
    const headers = new Headers();
    if (err.reconnect) headers.append("Set-Cookie", clearCookie(TOKEN_COOKIE));
    return Response.json({ error: err.message, reconnect: err.reconnect }, { status: err.status, headers });
  }
  console.error(err);
  const detail = err instanceof Error ? err.message : String(err);
  return Response.json({ error: `Strava request failed (${detail}). Try again in a moment.` }, { status: 502 });
}

// ---------- OAuth ----------

function connect(url: URL, clientId: string): Response {
  const state = randomToken();
  const auth = new URL(`${STRAVA}/oauth/authorize`);
  auth.searchParams.set("client_id", clientId);
  auth.searchParams.set("redirect_uri", `${url.origin}/api/strava/callback`);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("approval_prompt", "auto");
  auth.searchParams.set("scope", SCOPE);
  auth.searchParams.set("state", state);
  return new Response(null, {
    status: 302,
    headers: { Location: auth.toString(), "Set-Cookie": cookie(STATE_COOKIE, state, 600) },
  });
}

async function callback(request: Request, url: URL, clientId: string, secret: string): Promise<Response> {
  const headers = new Headers({ "Set-Cookie": clearCookie(STATE_COOKIE) });
  const state = url.searchParams.get("state");
  const expected = getCookie(request, STATE_COOKIE);
  if (!state || !expected || state !== expected)
    return donePage(false, "The sign-in link expired. Close this window and try again.", headers);
  if (url.searchParams.get("error"))
    return donePage(false, "Strava access wasn't granted.", headers);
  const granted = (url.searchParams.get("scope") ?? "").split(/[ ,]/);
  if (!granted.includes(SCOPE))
    return donePage(false, "Inclinist needs permission to upload activities. Try again and leave that box ticked.", headers);
  const code = url.searchParams.get("code");
  if (!code) return donePage(false, "Strava didn't send a code. Try again.", headers);

  const res = await tokenRequest({ client_id: clientId, client_secret: secret, code, grant_type: "authorization_code" });
  if (!res.ok) {
    console.error("strava token exchange", res.status, await res.text());
    return donePage(false, "Strava didn't accept the sign-in. Try again.", headers);
  }
  const tokens = toTokens(await res.json());
  headers.append("Set-Cookie", await tokenCookie(tokens, secret));
  return donePage(true, `Connected to Strava${tokens.athleteName ? ` as ${tokens.athleteName}` : ""}.`, headers);
}

function tokenRequest(body: Record<string, string>) {
  return fetch(`${STRAVA}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
}

function toTokens(j: any, prev?: Tokens): Tokens {
  if (!j?.access_token || !j?.refresh_token) throw new StravaError("Strava sent no tokens.", 502, true);
  const first = [j.athlete?.firstname, j.athlete?.lastname].filter(Boolean).join(" ");
  return {
    access: String(j.access_token),
    refresh: String(j.refresh_token),
    expiresAt: Number(j.expires_at) || Math.floor(Date.now() / 1000) + Number(j.expires_in || 21600),
    athleteId: j.athlete?.id ?? prev?.athleteId,
    athleteName: first || prev?.athleteName,
  };
}

/**
 * Runs `fn` with a valid access token, refreshing it first if it's about to
 * expire, and adds the updated cookie to the response.
 */
async function withTokens(
  request: Request,
  clientId: string,
  secret: string,
  fn: (access: string) => Promise<Response>,
): Promise<Response> {
  let tokens = await readTokens(request, secret);
  if (!tokens) throw new StravaError("Connect Strava first.", 401, true);
  let setCookie: string | null = null;
  if (tokens.expiresAt - REFRESH_MARGIN_S < Date.now() / 1000) {
    const res = await tokenRequest({
      client_id: clientId,
      client_secret: secret,
      refresh_token: tokens.refresh,
      grant_type: "refresh_token",
    });
    if (!res.ok) {
      console.error("strava refresh", res.status, await res.text());
      throw new StravaError("Your Strava sign-in has expired. Connect Strava again.", 401, true);
    }
    // Strava can hand out a new refresh token; the old one stops working, so always store the latest
    tokens = toTokens(await res.json(), tokens);
    setCookie = await tokenCookie(tokens, secret);
  }
  let res: Response;
  try {
    res = await fn(tokens.access);
  } catch (err) {
    // keep the refreshed tokens even when the call itself failed: Strava may have retired the old refresh token
    res = errorResponse(err);
  }
  if (!setCookie || res.headers.has("Set-Cookie")) return res;
  const out = new Response(res.body, res);
  out.headers.append("Set-Cookie", setCookie);
  return out;
}

// ---------- uploads ----------

async function upload(request: Request, access: string): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new StravaError("Send the activity as multipart form data.", 400);
  }
  const file = form.get("file");
  if (!file || typeof file === "string") throw new StravaError("No activity file.", 400);
  if (file.size > MAX_FILE_BYTES) throw new StravaError("The activity file is too big.", 413);
  const dataType = String(form.get("data_type") ?? "");
  if (!["tcx", "tcx.gz", "gpx", "gpx.gz", "fit", "fit.gz"].includes(dataType))
    throw new StravaError("Unsupported data_type.", 400);

  const out = new FormData();
  out.set("file", file, `activity.${dataType}`);
  out.set("data_type", dataType);
  out.set("sport_type", "VirtualRun");
  for (const k of ["name", "description", "external_id"] as const) {
    const v = form.get(k);
    if (typeof v === "string" && v.trim()) out.set(k, v.slice(0, k === "description" ? 2000 : 255));
  }

  const res = await fetch(`${API}/uploads`, { method: "POST", headers: auth(access), body: out });
  return relayUpload(res);
}

async function uploadStatus(id: string, access: string): Promise<Response> {
  const res = await fetch(`${API}/uploads/${id}`, { headers: auth(access) });
  return relayUpload(res);
}

/** Strava's upload status, trimmed to what the page needs. */
async function relayUpload(res: Response): Promise<Response> {
  const text = await res.text();
  let j: any = null;
  try {
    j = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  if (res.status === 401) throw new StravaError("Strava turned the sign-in down. Connect Strava again.", 401, true);
  if (res.status === 403) throw new StravaError("Strava refused the upload for this account (403). Check the app's athlete limit in your Strava API settings.", 403);
  if (res.status === 429) throw new StravaError("Strava's rate limit was hit. Try again in 15 minutes.", 429);
  if (!j || (!res.ok && !j.error)) {
    console.error("strava upload", res.status, text.slice(0, 500));
    throw new StravaError(`Strava answered ${res.status}.`, 502);
  }
  const error: string | null = j.error ? stripHtml(String(j.error)) : null;
  // "… duplicate of <a href='/activities/123'>…" – point at the existing activity
  const dup = typeof j.error === "string" ? j.error.match(/activities\/(\d+)/) : null;
  return Response.json({
    id: j.id_str ?? (j.id != null ? String(j.id) : null),
    status: j.status ?? null,
    error,
    activityId: j.activity_id != null ? String(j.activity_id) : dup ? dup[1] : null,
    duplicate: !!dup,
  });
}

const auth = (access: string) => ({ Authorization: `Bearer ${access}` });
const stripHtml = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

// ---------- the page shown in the popup after Strava ----------

function donePage(ok: boolean, message: string, headers: Headers): Response {
  const payload = JSON.stringify({ type: "strava-auth", ok, message }).replace(/</g, "\\u003c");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Strava · Inclinist</title>
<style>body{font:17px system-ui,sans-serif;background:#0b0d24;color:#e4e6f7;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center}</style>
</head><body><div><p>${escapeHtml(message)}</p><p style="color:#9a9cc0">You can close this window.</p></div>
<script>
const msg = ${payload};
try { new BroadcastChannel("inclinist-strava").postMessage(msg); } catch (e) {}
try { window.opener && window.opener.postMessage(msg, location.origin); } catch (e) {}
setTimeout(() => window.close(), ${ok ? 600 : 4000});
</script></body></html>`;
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(html, { status: ok ? 200 : 400, headers });
}

const escapeHtml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);

// ---------- cookies ----------

function cookie(name: string, value: string, maxAge: number) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
const clearCookie = (name: string) => cookie(name, "", 0);

function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}

function checkOrigin(request: Request, url: URL) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) throw new StravaError("Cross-site request refused.", 403);
  if (!origin && request.headers.get("Sec-Fetch-Site") === "cross-site")
    throw new StravaError("Cross-site request refused.", 403);
}

async function tokenCookie(tokens: Tokens, secret: string) {
  return cookie(TOKEN_COOKIE, await seal(tokens, secret), YEAR_S);
}

async function readTokens(request: Request, secret: string): Promise<Tokens | null> {
  const raw = getCookie(request, TOKEN_COOKIE);
  if (!raw) return null;
  try {
    const t = (await unseal(raw, secret)) as Tokens;
    return t?.access && t?.refresh ? t : null;
  } catch {
    return null; // tampered, or the client secret changed
  }
}

// ---------- AES-GCM sealing ----------

/** The derived key, per client secret: deriving it once per Worker instance instead of on every request. */
const keys = new Map<string, Promise<CryptoKey>>();

function cookieKey(secret: string): Promise<CryptoKey> {
  let k = keys.get(secret);
  if (!k) {
    k = deriveCookieKey(secret);
    keys.set(secret, k);
    k.catch(() => keys.delete(secret));
  }
  return k;
}

async function deriveCookieKey(secret: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      // the app's old name, kept: a new salt would sign everyone out of Strava
      salt: new TextEncoder().encode("trailrunner"),
      info: new TextEncoder().encode("strava token cookie v1"),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function seal(value: unknown, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(value));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cookieKey(secret), data));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64url(out);
}

async function unseal(sealed: string, secret: string): Promise<unknown> {
  const bytes = fromB64url(sealed);
  const iv = bytes.slice(0, 12);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await cookieKey(secret), bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}

function randomToken() {
  return b64url(crypto.getRandomValues(new Uint8Array(24)));
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
