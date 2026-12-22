// Types for the handler OpenNext generates at build time (.open-next/worker.js).
// wrangler.jsonc aliases "@open-next-worker" to the real file when bundling;
// tsconfig points the same name here so type-checking never reads the bundle.
declare const handler: {
  fetch(request: Request, env: Record<string, unknown>, ctx: ExecutionContext): Promise<Response>;
};
export default handler;
