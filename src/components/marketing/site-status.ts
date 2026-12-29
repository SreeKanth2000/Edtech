/**
 * Tiny cross-component signals for the marketing site:
 * - scene ready: the 3D planet has rendered (or its static fallback is final),
 *   so the loader can finish its counter.
 * - intro: the loader has gone (or was skipped); the hero may play its intro.
 * A listener added after the signal fired is called straight away.
 */
type Listener = () => void;

function signal() {
  let fired = false;
  const listeners = new Set<Listener>();
  return {
    fire() {
      if (fired) return;
      fired = true;
      listeners.forEach((l) => l());
      listeners.clear();
    },
    on(listener: Listener): () => void {
      if (fired) {
        listener();
        return () => {};
      }
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get fired() {
      return fired;
    },
  };
}

export const sceneReady = signal();

/**
 * Whether the homepage shows the 3D scene ("3d") or still illustrations ("still").
 * The 3D stage decides (device tier, reduced motion, WebGL errors, frame rate) and
 * every section that depends on it (the scroll journey) follows this one value, so
 * the two can never disagree. "pending" until the stage has decided (server render).
 */
export type SceneMode = "pending" | "3d" | "still";
export const sceneMode = (() => {
  let value: SceneMode = "pending";
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    getServer: (): SceneMode => "pending",
    set(next: SceneMode) {
      if (next === value) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
export const intro = signal();

/** Flags set on <html> by the inline boot script, before first paint. */
export const bootFlags = () => ({
  motionOk: typeof document !== "undefined" && document.documentElement.dataset.motion === "ok",
  loaderOn: typeof document !== "undefined" && document.documentElement.dataset.loader === "on",
});

export const LOADER_SEEN_KEY = "site-loader-seen";

/**
 * Runs before first paint (inline in the marketing layout). Sets
 * data-motion="ok" unless the user prefers reduced motion (CSS then pre-hides
 * elements that animate in), and data-loader="on" on the first visit of a
 * session, so the loader shows with no flash and no layout shift.
 */
export const BOOT_SCRIPT = `(function(){try{var d=document.documentElement;if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.dataset.motion='ok';var seen=null;try{seen=sessionStorage.getItem('${LOADER_SEEN_KEY}')}catch(e){}if(!seen)d.dataset.loader='on';}catch(e){}})();`;
