import { buildTcx, type ActivityInput } from "./tcx";

// Browser side of "Share to Strava". The Worker (worker/strava.ts) does the
// OAuth and holds the tokens in an HttpOnly cookie; this file only builds the
// activity file and talks to /api/strava/*.

export interface StravaStatus {
  /** the Worker has the Strava app's client id and secret */
  configured: boolean;
  connected: boolean;
  athlete: string | null;
}

export class StravaApiError extends Error {
  constructor(
    message: string,
    /** the sign-in is gone: connect again */
    public reconnect = false,
  ) {
    super(message);
  }
}

async function json<T>(res: Response): Promise<T> {
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new StravaApiError(body?.error || `Strava request failed (${res.status}).`, !!body?.reconnect);
  return body as T;
}

export async function stravaStatus(): Promise<StravaStatus> {
  const res = await fetch("/api/strava/status", { credentials: "same-origin" });
  if (res.status === 404) return { configured: false, connected: false, athlete: null }; // pnpm dev: no Worker
  return json<StravaStatus>(res);
}

export async function disconnectStrava(): Promise<void> {
  await fetch("/api/strava/disconnect", { method: "POST", credentials: "same-origin" });
}

/**
 * Open Strava's consent page in a popup and wait until the Worker's callback
 * says how it went. Must be called straight from a click, or the popup is
 * blocked. The run stays on screen in this window the whole time.
 */
export function connectStrava(): Promise<void> {
  const popup = window.open("/api/strava/connect", "trailrunner-strava", "popup,width=620,height=760");
  if (!popup) return Promise.reject(new StravaApiError("Allow pop-ups for this site to connect Strava."));
  return new Promise((resolve, reject) => {
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("trailrunner-strava") : null;
    let done = false;
    const finish = (ok: boolean, message?: string) => {
      if (done) return;
      done = true;
      channel?.close();
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocus);
      clearTimeout(timer);
      if (ok) resolve();
      else reject(new StravaApiError(message || "Strava wasn't connected."));
    };
    const handle = (data: unknown) => {
      const d = data as { type?: string; ok?: boolean; message?: string } | null;
      if (d?.type === "strava-auth") finish(!!d.ok, d.message);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin === location.origin) handle(e.data);
    };
    // Strava's pages can cut the popup off from this window (no message arrives), so also check
    // when you come back to it; a closed popup and no connection means you gave up
    const onFocus = () => {
      setTimeout(() => {
        if (done) return;
        stravaStatus()
          .then((s) => {
            if (s.connected) finish(true);
            else if (popup.closed) finish(false, "Strava wasn't connected.");
          })
          .catch(() => {});
      }, 400);
    };
    if (channel) channel.onmessage = (e) => handle(e.data);
    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocus);
    const timer = setTimeout(() => finish(false, "Strava sign-in timed out. Try again."), 10 * 60 * 1000);
  });
}

export interface ShareMeta {
  name: string;
  description: string;
  /** stable per run, so sharing the same run twice finds the first upload */
  externalId: string;
}

export interface ShareResult {
  activityId: string;
  /** Strava already had this run */
  duplicate: boolean;
}

interface UploadStatus {
  id: string | null;
  status: string | null;
  error: string | null;
  activityId: string | null;
  duplicate: boolean;
}

/** Build the TCX, upload it as a VirtualRun and wait for Strava to process it. */
export async function shareRun(
  input: ActivityInput,
  meta: ShareMeta,
  onProgress?: (msg: string) => void,
): Promise<ShareResult> {
  const tcx = buildTcx(input);
  const { blob, dataType } = await compress(tcx);

  const form = new FormData();
  form.set("file", blob, `${meta.externalId}.${dataType}`);
  form.set("data_type", dataType);
  form.set("name", meta.name);
  form.set("description", meta.description);
  form.set("external_id", meta.externalId);
  onProgress?.("Uploading…");
  let s = await json<UploadStatus>(
    await fetch("/api/strava/upload", { method: "POST", body: form, credentials: "same-origin" }),
  );

  onProgress?.("Strava is processing it…");
  const deadline = Date.now() + 60_000;
  // Strava asks for at most one poll a second; most uploads are done in a few seconds, so start
  // quick and back off (1, 1.5, 2.25 … up to 5 s): about 15 polls at most instead of 40
  let wait = 1000;
  while (!s.activityId && !s.error) {
    if (!s.id || Date.now() > deadline)
      throw new StravaApiError("Strava is still processing the run. It should show up in your feed shortly.");
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(wait * 1.5, 5000);
    s = await json<UploadStatus>(await fetch(`/api/strava/upload/${s.id}`, { credentials: "same-origin" }));
  }
  if (s.activityId) return { activityId: s.activityId, duplicate: s.duplicate };
  throw new StravaApiError(s.error || "Strava couldn't process the run.");
}

/** gzip the file when the browser can (a long run's TCX shrinks about tenfold). */
async function compress(text: string): Promise<{ blob: Blob; dataType: "tcx" | "tcx.gz" }> {
  const plain = new Blob([text], { type: "application/vnd.garmin.tcx+xml" });
  if (typeof CompressionStream === "undefined") return { blob: plain, dataType: "tcx" };
  const gz = await new Response(plain.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  return { blob: new Blob([gz], { type: "application/gzip" }), dataType: "tcx.gz" };
}

export const activityUrl = (id: string) => `https://www.strava.com/activities/${id}`;
