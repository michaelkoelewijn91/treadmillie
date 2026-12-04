import { useEffect, useRef } from "react";
import type { GpxRoute } from "~/lib/gpx";

interface ProfileState {
  route: GpxRoute | null;
  routeDist: number;
  following: boolean;
  speedKmh: number;
}

const INK = "#2b2140";
const FONT = "'Fredoka', system-ui, sans-serif";
const FRAME_MS = 50; // ~20 fps is plenty for drifting clouds

/** Cartoon sky with a spinning sun, drifting clouds and the route's hills; a runner bounces along. */
export function ElevationProfile(props: ProfileState) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let timeout: ReturnType<typeof setTimeout>;
    let frame = 0;
    const draw = () => drawProfile(canvas, latest.current);
    const loop = () => {
      draw();
      timeout = setTimeout(() => (frame = requestAnimationFrame(loop)), FRAME_MS);
    };
    loop();
    window.addEventListener("resize", draw);
    return () => {
      clearTimeout(timeout);
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", draw);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="mt-2 block h-[190px] w-full rounded-[20px] border-3 border-ink bg-sky shadow-pop-lg"
    />
  );
}

function drawProfile(c: HTMLCanvasElement, { route, routeDist, following, speedKmh }: ProfileState) {
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  c.width = c.clientWidth * dpr;
  c.height = c.clientHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = c.clientWidth;
  const h = c.clientHeight;
  const pad = 14;
  const t = performance.now() / 1000;

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#7cc8ff");
  sky.addColorStop(1, "#d4f0ff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // sun with rays
  ctx.save();
  ctx.translate(w * 0.7, 38);
  ctx.rotate(t * 0.3);
  ctx.strokeStyle = "#ffb703";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (let k = 0; k < 10; k++) {
    ctx.rotate(Math.PI / 5);
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(32, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(w * 0.7, 38, 18, 0, 7);
  ctx.fillStyle = "#ffd23f";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // drifting clouds
  const cloud = (cx: number, cy: number, s: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 12 * s, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(cx + 14 * s, cy - 10 * s, 14 * s, Math.PI, Math.PI * 1.85);
    ctx.arc(cx + 32 * s, cy - 4 * s, 12 * s, Math.PI * 1.3, Math.PI * 0.5);
    ctx.closePath();
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  };
  cloud(((t * 8) % (w + 120)) - 60, 34, 1);
  cloud(((t * 5 + w * 0.55) % (w + 120)) - 60, 60, 0.7);

  if (!route) {
    ctx.fillStyle = INK;
    ctx.font = `600 16px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("Load a GPX file and some hills will pop up here! ⛰️", w / 2, h - 30);
    ctx.textAlign = "left";
    return;
  }

  const e = route.ele;
  const lo = Math.min(...e);
  const hi = Math.max(...e);
  const rng = Math.max(hi - lo, 10);
  const x = (i: number) => pad + (i / (e.length - 1)) * (w - 2 * pad);
  const y = (v: number) => h - 18 - ((v - lo) / rng) * (h - 70);
  const done = Math.min(routeDist / route.step, e.length - 1);
  const hillPath = () => {
    ctx.beginPath();
    ctx.moveTo(-5, h + 5);
    ctx.lineTo(-5, y(e[0]));
    e.forEach((v, i) => ctx.lineTo(x(i), y(v)));
    ctx.lineTo(w + 5, y(e[e.length - 1]));
    ctx.lineTo(w + 5, h + 5);
    ctx.closePath();
  };

  // hills
  hillPath();
  ctx.fillStyle = "#6ccf5a";
  ctx.fill();
  if (done > 0) {
    // covered part turns golden
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, x(done), h);
    ctx.clip();
    hillPath();
    ctx.fillStyle = "#ffb347";
    ctx.fill();
    ctx.restore();
  }
  hillPath();
  ctx.lineWidth = 3.5;
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.stroke();

  // finish flag
  const fx = x(e.length - 1) - 4;
  const fy = y(e[e.length - 1]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(fx, fy);
  ctx.lineTo(fx, fy - 34);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(fx, fy - 34);
  ctx.lineTo(fx - 20, fy - 27);
  ctx.lineTo(fx, fy - 20);
  ctx.closePath();
  ctx.fillStyle = "#ff6b6b";
  ctx.fill();
  ctx.stroke();

  // bouncing runner
  const i = Math.round(done);
  const bob = following && speedKmh > 0 ? Math.abs(Math.sin(t * 8)) * 5 : 0;
  ctx.font = "30px system-ui";
  ctx.textAlign = "center";
  ctx.save();
  ctx.translate(x(i), y(e[i]) - 4 - bob);
  ctx.scale(-1, 1); // face right
  ctx.fillText("🏃", 0, 0);
  ctx.restore();
  ctx.textAlign = "left";

  // labels
  ctx.font = `600 13px ${FONT}`;
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#fff";
  ctx.fillStyle = INK;
  const label = (s: string, lx: number, ly: number) => {
    ctx.strokeText(s, lx, ly);
    ctx.fillText(s, lx, ly);
  };
  label(`▲ ${Math.round(hi)} m`, 12, 22);
  label(`▼ ${Math.round(lo)} m`, 12, 42);
}
