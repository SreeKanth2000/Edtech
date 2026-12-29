"use client";

import { qualificationHref } from "@/lib/content/catalogue";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Component, useCallback, useEffect, useState, type ReactNode, type RefObject } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import { sceneMode, sceneReady } from "../site-status";
import { PlanetIllustration } from "./planet-illustration";
import { SKY_CSS } from "./sky";
import { detectTier, forcedTier, type Tier } from "./tier";

// three.js and the scene load after the page's text and buttons, in their own chunk.
const PlanetScene = dynamic(() => import("./scene"), { ssr: false });

/** Any error inside the 3D scene → static illustration, never a broken hero. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Fixed, full-screen stage behind the hero and the scroll journey. Shows the
 * static illustration first (server-rendered), then cross-fades to the 3D
 * scene once it has drawn. Low tier, WebGL errors and a failed frame-rate
 * check keep the illustration. Pauses rendering whenever `watch` is off
 * screen or the tab is hidden. Decorative: aria-hidden.
 */
export function PlanetStage({
  watch,
  eventSource,
}: {
  /** The section(s) the stage belongs to: rendering stops when this leaves the viewport. */
  watch: RefObject<HTMLElement | null>;
  /** Element whose pointer events reach the scene. */
  eventSource: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const [tier, setTier] = useState<Tier | null>(null);
  const [frozen, setFrozen] = useState(false);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const t = detectTier();
    setTier(t);
    const reduce = prefersReducedMotion();
    setFrozen(reduce);
    if (t === "low" || reduce) sceneReady.fire();
  }, []);

  useEffect(() => {
    const el = watch.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { rootMargin: "100px 0px" });
    io.observe(el);
    const vis = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [watch]);

  const onReady = useCallback(() => {
    setReady(true);
    sceneReady.fire();
  }, []);
  const toFallback = useCallback(() => {
    setFallback(true);
    sceneReady.fire();
  }, []);
  const onSelectSubject = useCallback((subject: string) => router.push(qualificationHref(subject)), [router]);

  // Reduced motion gets the still illustrations, like low-tier devices: the scroll journey
  // only drives the 3D camera when it pins, and it doesn't pin with reduced motion.
  const use3D = tier !== null && tier !== "low" && !fallback && !frozen;
  useEffect(() => {
    if (tier !== null) sceneMode.set(use3D ? "3d" : "still");
  }, [tier, use3D]);
  const showIllustration = !use3D || !ready;

  // Lets page CSS hide stand-ins (the CSS book cover) while the 3D scene is showing.
  const showing3D = use3D && ready;
  useEffect(() => {
    const d = document.documentElement;
    if (showing3D) d.dataset.scene = "3d";
    else delete d.dataset.scene;
    return () => {
      delete d.dataset.scene;
    };
  }, [showing3D]);

  return (
    <div
      data-scene-root
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 transition-[visibility] duration-0"
      style={{ visibility: onScreen ? "visible" : "hidden", background: SKY_CSS }}
    >
      <div data-illustration>
      <PlanetIllustration
        className={`absolute top-[75%] left-1/2 w-[min(70vw,400px)] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 md:top-1/2 md:left-[65%] md:w-[min(46vw,78vh,640px)] ${
          showIllustration ? "opacity-100" : "opacity-0"
        }`}
      />
      </div>
      {use3D && (
        <div className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
          <SceneBoundary onError={toFallback}>
            <PlanetScene
              tier={tier}
              frozen={frozen}
              active={onScreen && tabVisible}
              eventSource={eventSource}
              onReady={onReady}
              onLowFrameRate={forcedTier() ? () => {} : toFallback}
              onSelectSubject={onSelectSubject}
            />
          </SceneBoundary>
        </div>
      )}
    </div>
  );
}
