import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth-core/server";

// Better Auth's endpoints (Google callback, sessions, reset links…).
export const GET = (req: Request) => toNextJsHandler(getAuth()).GET(req);
export const POST = (req: Request) => toNextJsHandler(getAuth()).POST(req);
