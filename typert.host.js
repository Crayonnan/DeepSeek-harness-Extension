// Hand-written Typert host manifest for the quotaBar Remote.
// The typert-loader imports this via package.json exports["./typert"] and
// registers it into ctx.typert.local, which the Host gateway uses to claim
// and dispatch the "quotaBar/status" and "quotaBar/usage" endpoints in strict mode.
import { z } from "zod";

const windowSchema = z.object({
  status: z.string().nullable(),
  percent: z.number().nullable(),
  resetsAt: z.string().nullable(),
});

const balanceInfoSchema = z.object({
  currency: z.string().nullable(),
  total: z.string().nullable(),
  granted: z.string().nullable(),
  toppedUp: z.string().nullable(),
});

const statusResultSchema = z.object({
  kind: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  reason: z.string().nullable(),
  error: z.string().nullable(),
  usage: z
    .object({
      rolling: windowSchema.nullable(),
      weekly: windowSchema.nullable(),
      monthly: windowSchema.nullable(),
    })
    .nullable(),
  balance: z
    .object({
      isAvailable: z.boolean().nullable(),
      infos: z.array(balanceInfoSchema),
    })
    .nullable(),
});

const modelUsageSchema = z.object({
  provider: z.string().nullable(),
  model: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheWriteTokens: z.number(),
  reasoningTokens: z.number(),
  costUsd: z.number(),
  costKnown: z.boolean(),
});

const usageResultSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  files: z.number(),
  filesParsed: z.number(),
  sessions: z.number(),
  models: z.array(modelUsageSchema),
  totalUsd: z.number(),
  totalCostKnown: z.boolean(),
  firstTime: z.number().nullable(),
  lastTime: z.number().nullable(),
});

export const TYPERT = {
  package: "dsh-quota-bar",
  face: "host",
  schemas: [],
  invocations: [
    {
      id: "dsh-quota-bar#quotaBar/status",
      service: "quotaBar",
      namespace: "quotaBar",
      method: "status",
      invocation: { kind: "direct" },
      parameters: [],
      result: {
        mode: "strict",
        typeSymbol: "dsh-quota-bar#QuotaBarStatus",
        schema: statusResultSchema,
      },
    },
    {
      id: "dsh-quota-bar#quotaBar/usage",
      service: "quotaBar",
      namespace: "quotaBar",
      method: "usage",
      invocation: { kind: "direct" },
      parameters: [],
      result: {
        mode: "strict",
        typeSymbol: "dsh-quota-bar#QuotaBarUsage",
        schema: usageResultSchema,
      },
    },
  ],
  model: { services: [], events: [], objects: [] },
};
