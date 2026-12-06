import { useEffect, useRef, useState, type FormEvent } from "react";
import { km } from "~/lib/format";
import type { GpxRoute } from "~/lib/gpx";
import {
  loadYouTubeApi,
  parseYouTubeId,
  youTubeError,
  YT_ENDED,
  YT_PLAYING,
  type YTPlayer,
} from "~/lib/youtube";
import { SoundIcon, VideoIcon } from "./icons";
import { ProfileChart } from "./ProfileChart";
import { btn } from "./ui";

// The run screen's route stage as a YouTube video: the video fills the stage
// behind the run's numbers, plays while you run and pauses with the run, with
// a link field, a sound switch and the same slim elevation strip as 3D.

const pill =
  "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-night/85 px-3.5 text-[13px] font-semibold text-haze hover:bg-raised";

/** Extra height cut off top and bottom, so YouTube's title bar and logo stay out of view. */
const CROP_PX = 64;
/**
 * The player is laid out no wider than this many device pixels and scaled up
 * to fill the stage. YouTube picks the stream quality from the player's size,
 * so a full-screen player on a large or retina screen would otherwise pull 4K
 * and stutter; ~1080p is plenty behind the numbers.
 */
const MAX_PLAYER_DEVICE_PX = 1920;
const YT_BUFFERING = 3;

export function VideoStage({
  route,
  posM,
  url,
  onUrl,
  playing,
  sound,
  onSound,
}: {
  route: GpxRoute;
  posM: number;
  url: string;
  onUrl: (url: string) => void;
  /** false while the run is paused */
  playing: boolean;
  sound: boolean;
  onSound: (on: boolean) => void;
}) {
  const videoId = parseYouTubeId(url);
  const [editing, setEditing] = useState(!videoId);
  const box = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [ready, setReady] = useState(false);
  /** shown once the first frame plays, so YouTube's thumbnail and play button never show */
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the browser refused to start the video with sound until a tap */
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // latest wishes, for the player's callbacks
  const want = useRef({ playing, sound });
  want.current = { playing, sound };

  // cover-fit: the 16:9 frame always fills the stage, the overflow is cropped
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // one player per video
  useEffect(() => {
    if (!videoId || !mount.current) return;
    let gone = false;
    setReady(false);
    setStarted(false);
    setError(null);
    const target = document.createElement("div");
    mount.current.replaceChildren(target);
    loadYouTubeApi()
      .then((YT) => {
        if (gone) return;
        player.current = new YT.Player(target, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 1,
            mute: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            rel: 0,
            iv_load_policy: 3,
            playsinline: 1,
            cc_load_policy: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: ({ target: p }) => {
              if (gone) return;
              setReady(true);
              if (want.current.sound) p.unMute();
              else p.mute();
              if (want.current.playing) p.playVideo();
              else p.pauseVideo();
              // browsers may refuse to autoplay with sound: then play muted
              // and offer a tap for sound, rather than show a stopped video
              if (want.current.sound && want.current.playing)
                setTimeout(() => {
                  if (gone || !want.current.playing) return;
                  const st = p.getPlayerState();
                  if (st === YT_PLAYING || st === YT_BUFFERING) return;
                  p.mute();
                  p.playVideo();
                  setSoundBlocked(true);
                }, 1500);
            },
            onStateChange: ({ data, target: p }) => {
              if (gone) return;
              if (data === YT_PLAYING) setStarted(true);
              // loop: a long run outlasts most videos
              if (data === YT_ENDED) {
                p.seekTo(0, true);
                if (want.current.playing) p.playVideo();
              }
            },
            onError: ({ data }) => !gone && setError(youTubeError(data)),
          },
        });
      })
      .catch((e: Error) => !gone && setError(e.message));
    return () => {
      gone = true;
      player.current?.destroy();
      player.current = null;
    };
  }, [videoId]);

  // follow the run: pause and resume with it
  useEffect(() => {
    const p = player.current;
    if (!ready || !p) return;
    if (playing) p.playVideo();
    else p.pauseVideo();
  }, [playing, ready]);

  useEffect(() => {
    const p = player.current;
    if (!ready || !p) return;
    if (sound) {
      p.unMute();
      p.setVolume(100);
    } else p.mute();
  }, [sound, ready]);

  const coverW = Math.max(size.w, (size.h + CROP_PX * 2) * (16 / 9));
  const coverH = coverW * (9 / 16);
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const playerW = Math.min(coverW, MAX_PLAYER_DEVICE_PX / dpr);
  const scale = playerW > 0 ? coverW / playerW : 1;

  return (
    <>
      <div ref={box} aria-hidden="true" className="absolute inset-0 overflow-hidden bg-deep">
        <div
          ref={mount}
          // the player can't be clicked or focused: it is only a picture
          className={`pointer-events-none absolute top-1/2 left-1/2 transition-opacity duration-700 [&>iframe]:size-full ${
            started && !error ? "opacity-100" : "opacity-0"
          }`}
          style={{
            width: playerW,
            height: playerW * (9 / 16),
            transform: `translate(-50%, -50%) scale(${scale})`,
          }}
          tabIndex={-1}
        />
        {/* a paused YouTube player shows suggestions: dim them away with the run */}
        <div
          className={`pointer-events-none absolute inset-0 bg-night transition-opacity duration-300 ${
            !playing && started ? "opacity-80" : "opacity-0"
          }`}
        />
      </div>
      {/* keep the overlaid text readable on any video */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-linear-to-b from-night/85 via-night/45 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-linear-to-t from-night/85 to-transparent"
      />

      {(editing || !videoId || error) && (
        <div className="absolute inset-x-4 top-1/2 z-[3] mx-auto max-w-[520px] -translate-y-1/2">
          <VideoLinkForm
            url={url}
            error={error}
            onUrl={(u) => {
              onUrl(u);
              setEditing(false);
            }}
            onCancel={videoId && !error ? () => setEditing(false) : undefined}
          />
        </div>
      )}
      {videoId && !error && !started && !editing && (
        <p
          role="status"
          className="absolute top-1/2 left-1/2 z-[2] -translate-1/2 rounded-full bg-night/85 px-4 py-2 text-sm text-haze"
        >
          {playing ? "Loading video…" : "Video starts when you resume"}
        </p>
      )}

      <div className="absolute inset-x-4 bottom-[86px] z-[2] flex items-center justify-between gap-2 sm:inset-x-6">
        <button type="button" onClick={() => setEditing(true)} className={pill}>
          <VideoIcon size={16} />
          {videoId ? "Change video" : "Add video"}
        </button>
        {videoId && (
          <button
            type="button"
            onClick={() => {
              if (soundBlocked) {
                // this tap is the go-ahead the browser wanted
                setSoundBlocked(false);
                if (sound) {
                  player.current?.unMute();
                  player.current?.setVolume(100);
                  return;
                }
              }
              onSound(!sound);
            }}
            aria-pressed={sound && !soundBlocked}
            aria-label={
              soundBlocked
                ? "Video muted by the browser. Tap for sound."
                : sound
                  ? "Video sound on. Tap to mute."
                  : "Video sound off. Tap to unmute."
            }
            className={soundBlocked ? `${pill} bg-lime! text-night! hover:bg-lime-hi!` : pill}
          >
            <SoundIcon size={16} on={sound && !soundBlocked} />
            {soundBlocked ? "Tap for sound" : sound ? "Sound on" : "Muted"}
          </button>
        )}
      </div>

      <div className="absolute inset-x-0 bottom-0 z-[1] h-[78px]">
        <ProfileChart
          route={route}
          posM={posM}
          look="run"
          padTop={24}
          padBottom={20}
          fill="rgb(54 59 134 / 0.75)"
          label={`Elevation profile; you are at ${km(posM, 1)} km of ${km(route.total, 1)} km`}
          className="h-full"
        />
      </div>
    </>
  );
}

/** Paste a YouTube link. Used on the run screen and in setup. */
export function VideoLinkForm({
  url,
  error,
  onUrl,
  onCancel,
}: {
  url: string;
  error?: string | null;
  onUrl: (url: string) => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(url);
  const [bad, setBad] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() && !parseYouTubeId(text)) return setBad(true);
    onUrl(text.trim());
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-3xl bg-night/90 p-5 backdrop-blur-md">
      <label htmlFor="video-url" className="text-[15px] font-bold">
        Run with a YouTube video
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="video-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://www.youtube.com/watch?v=…"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setBad(false);
          }}
          aria-invalid={bad}
          aria-describedby="video-url-help"
          className="h-12 min-w-0 flex-[1_1_240px] rounded-[14px] bg-raised px-3.5 text-[15px] text-white outline-none placeholder:text-mist focus:outline-3 focus:outline-lime"
        />
        <button type="submit" className={`${btn.primary} h-12 px-5 text-[15px]`}>
          Play
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={`${btn.secondary} h-12 px-4 text-[15px]`}>
            Cancel
          </button>
        )}
      </div>
      <p id="video-url-help" className={`text-xs leading-snug ${bad || error ? "text-warn" : "text-mist"}`}>
        {bad
          ? "That isn't a YouTube link. Copy the address of a YouTube video and paste it here."
          : (error ??
            "It plays behind your numbers and pauses when you pause. Saved for this route.")}
      </p>
    </form>
  );
}
