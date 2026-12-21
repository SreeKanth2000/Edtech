"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { getLessonPlayer } from "./video-actions";

/** Cloudflare's player SDK: wraps the iframe so we can hear play/pause/time events. */
const SDK_URL = "https://embed.cloudflarestream.com/embed/sdk.latest.js";
/** Save the position this often while the video plays. */
const SAVE_EVERY_MS = 20_000;

type StreamPlayer = {
  currentTime: number;
  addEventListener: (event: string, fn: () => void) => void;
};
declare global {
  interface Window {
    Stream?: (iframe: HTMLIFrameElement) => StreamPlayer;
  }
}

let sdk: Promise<void> | null = null;
function loadSdk() {
  sdk ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK_URL;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      sdk = null;
      reject(new Error("player sdk"));
    };
    document.head.appendChild(s);
  });
  return sdk;
}

/**
 * A lesson video that loads nothing until the student presses play: no
 * iframe, no token, no video bytes. Then it signs a URL on the server, starts
 * where they left off, and saves progress every ~20 s, on pause, at the end,
 * and when the page closes.
 */
export function LessonVideo({ lessonId, title, trackProgress }: { lessonId: string; title: string; trackProgress: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const frame = useRef<HTMLIFrameElement>(null);

  const start = () => {
    setError("");
    startTransition(async () => {
      const res = await getLessonPlayer(lessonId);
      if (res.ok) setUrl(res.url);
      else setError(res.error);
    });
  };

  useEffect(() => {
    if (!url || !trackProgress || !frame.current) return;
    const iframe = frame.current;
    let player: StreamPlayer | null = null;
    let lastSaved = 0;
    let lastSent = -1;
    let cancelled = false;

    const send = (ended = false, beacon = false) => {
      if (!player) return;
      const positionSec = Math.floor(player.currentTime || 0);
      if (!ended && positionSec === lastSent) return;
      lastSent = positionSec;
      lastSaved = Date.now();
      const body = JSON.stringify({ lessonId, positionSec, ended });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon("/api/progress", body);
      else void fetch("/api/progress", { method: "POST", body, keepalive: true }).catch(() => {});
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") send(false, true);
    };
    const onPageHide = () => send(false, true);

    loadSdk()
      .then(() => {
        if (cancelled || !window.Stream) return;
        player = window.Stream(iframe);
        player.addEventListener("timeupdate", () => {
          if (Date.now() - lastSaved >= SAVE_EVERY_MS) send();
        });
        player.addEventListener("pause", () => send());
        player.addEventListener("ended", () => send(true));
        lastSaved = Date.now();
      })
      .catch(() => {
        // Without the SDK the video still plays; only progress saving is lost.
      });
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      cancelled = true;
      send(false, true);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [url, lessonId, trackProgress]);

  return (
    <div className="relative overflow-hidden rounded-2xl bg-black aspect-video">
      {url ? (
        <iframe
          ref={frame}
          src={url}
          className="h-full w-full"
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          title={title}
        />
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={isPending}
          className="group absolute inset-0 flex flex-col items-center justify-center gap-3 text-white"
          aria-label={`Play video: ${title}`}
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15 transition group-hover:bg-white/25 group-active:scale-95">
            {isPending ? (
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
            ) : (
              <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7" fill="currentColor" aria-hidden>
                <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
              </svg>
            )}
          </span>
          <span className="text-sm font-medium text-white/80">{isPending ? "Loading…" : "Play video"}</span>
          {error && <span className="max-w-xs px-4 text-center text-sm text-red-300">{error}</span>}
        </button>
      )}
    </div>
  );
}
