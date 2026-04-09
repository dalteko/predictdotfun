import { z } from "zod";

// ─── CRE Workflow Config ─────────────────────────────────────────────────
export const evmConfigSchema = z.object({
  chainSelectorName: z.string(),
  marketAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  gasLimit: z.string(),
});

export const configSchema = z.object({
  evms: z.array(evmConfigSchema).min(1),
});

export type Config = z.infer<typeof configSchema>;

// ─── LLM Response ────────────────────────────────────────────────────────
export const llmResponseSchema = z.object({
  result: z.enum(["YES", "NO", "INCONCLUSIVE"]),
  confidence: z.number().int().min(0).max(10000),
});

export type LLMResponse = z.infer<typeof llmResponseSchema>;

// ─── Majority Vote Result ────────────────────────────────────────────────
export type VoteOutcome = "YES" | "NO" | "INCONCLUSIVE" | "NO_RESOLUTION";

export interface VoteResult {
  outcome: VoteOutcome;
  respondedCount: number;
}

// ─── Onchain Outcome Enum (mirrors Solidity) ─────────────────────────────
export const OutcomeMap = {
  YES: 2,
  NO: 1,
  INCONCLUSIVE: 3,
} as const;
