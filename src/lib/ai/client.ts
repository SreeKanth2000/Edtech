import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/server";

export const AI_MODEL = "claude-opus-5-5";

/** Claude Opus 5.5 list price, USD per million tokens. */
const USD_PER_MTOK = { input: 4, output: 20 };
/** Approximate; only used to enforce AI_MONTHLY_SPEND_LIMIT_INR, not for billing. */
const INR_PER_USD = 90;

/** A failure worth showing to the user as-is (not configured, budget used, declined, incomplete). */
export class AiError extends Error {}

type Effort = "low" | "medium" | "high";

/**
 * One structured call: the reply is parsed against `schema`. Checks the
 * monthly spend cap first and logs the cost afterwards. Refusals fall back to
 * another model server-side ("default" fallbacks).
 */
export async function generateStructured<S extends z.ZodType>(opts: {
  userId: string;
  feature: string;
  system: string;
  prompt: string;
  schema: S;
  effort?: Effort;
  maxTokens?: number;
}): Promise<z.infer<S>> {
  const apiKey = serverEnv.aiApiKey();
  if (!apiKey) throw new AiError("AI features aren't set up yet: add AI_API_KEY to the environment.");

  const admin = createAdminClient();
  const { data: spent } = await admin.rpc("ai_spend_this_month");
  if (Number(spent ?? 0) >= serverEnv.aiMonthlySpendLimitInr()) {
    throw new AiError("This month's AI budget has been used up. Try again next month or raise AI_MONTHLY_SPEND_LIMIT_INR.");
  }

  const client = new Anthropic({ apiKey });
  let response;
  try {
    response = await client.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: opts.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
      messages: [{ role: "user", content: opts.prompt }],
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) throw new AiError("The AI service is busy. Please try again in a minute.");
    if (err instanceof Anthropic.AuthenticationError) throw new AiError("The AI key was rejected. Check AI_API_KEY.");
    if (err instanceof Anthropic.APIError) throw new AiError(`The AI service returned an error (${err.status}). Please try again.`);
    throw err;
  }

  const { input_tokens, output_tokens } = response.usage;
  const costInr = ((input_tokens * USD_PER_MTOK.input + output_tokens * USD_PER_MTOK.output) / 1_000_000) * INR_PER_USD;
  await admin.from("ai_usage").insert({
    user_id: opts.userId,
    feature: opts.feature,
    input_tokens,
    output_tokens,
    cost_inr: costInr,
  });

  if (response.stop_reason === "refusal") throw new AiError("The AI declined this request.");
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new AiError("The AI's answer was cut short. Try asking for less at once.");
  }
  return response.parsed_output as z.infer<S>;
}
