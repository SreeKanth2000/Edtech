"use client";

import { useEffect, useRef } from "react";

/**
 * Cloudflare Turnstile bot check for the sign-in, sign-up and reset forms.
 * Put it inside the <form>: the widget adds a hidden "cf-turnstile-response"
 * field, which the server action forwards to Better Auth's captcha plugin.
 * "interaction-only" keeps it invisible unless Cloudflare needs the visitor
 * to click. Renders nothing until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;
function loadTurnstile() {
  loading ??= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function Turnstile() {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!SITE_KEY || !el) return;
    let widget: string | null = null;
    let api: TurnstileApi | null = null;
    let cancelled = false;
    // Tokens work once: after each submit, fetch a fresh one for a retry.
    const form = el.closest("form");
    const onSubmit = () => setTimeout(() => widget && api?.reset(widget), 0);
    form?.addEventListener("submit", onSubmit);

    loadTurnstile()
      .then((t) => {
        if (cancelled) return;
        api = t;
        widget = t.render(el, { sitekey: SITE_KEY, appearance: "interaction-only", "response-field-name": "cf-turnstile-response" });
      })
      .catch(() => {
        // Script blocked: the server will answer "complete the security check".
      });
    return () => {
      cancelled = true;
      form?.removeEventListener("submit", onSubmit);
      if (widget) api?.remove(widget);
    };
  }, []);

  if (!SITE_KEY) return null;
  return <div ref={box} className="empty:hidden" />;
}
