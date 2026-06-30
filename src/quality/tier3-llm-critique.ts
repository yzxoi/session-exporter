import type { SessionExportReport } from "../lib/types"

/**
 * Tier 3 — optional LLM critique of exported trajectories.
 *
 * When enabled (via config quality.critique.enabled), this module runs a structured
 * critique over the exported trajectory and returns JSON scores.
 *
 * v0.1: Deterministic placeholder critique.
 * Future versions may integrate with an LLM provider for actual scoring.
 */
export interface CritiqueResult {
  enabled: boolean
  scores: {
    reasoningAlignment: number
    processQuality: number
    hallucinationRisk: number
    luckyPassRisk: number
    verificationAdequacy: number
    trainingSuitability: number
  }
  summary: string
  modelID: string | null
}

/**
 * Run a structured critique over the session export.
 *
 * In v0.1, this returns a deterministic placeholder based on existing quality signals.
 * In a future version, when `quality.critique.modelID` is configured, this will delegate
 * to an LLM for actual scoring.
 *
 * Tier 3 must NOT block exports by default.
 */
export function runCritique(
  report: SessionExportReport,
  config: { enabled: boolean; modelID: string | null; maxTokens: number },
): CritiqueResult {
  if (!config.enabled) {
    return {
      enabled: false,
      scores: {
        reasoningAlignment: 0,
        processQuality: 0,
        hallucinationRisk: 0,
        luckyPassRisk: 0,
        verificationAdequacy: 0,
        trainingSuitability: 0,
      },
      summary: "Critique disabled.",
      modelID: null,
    }
  }

  // Deterministic baseline: derive scores from structural signals in the export
  let totalMessages = 0
  let totalToolCalls = 0
  let completedToolCalls = 0
  let errorToolCalls = 0
  let hasReasoning = false
  let hasVerification = false
  let editCount = 0
  let readCount = 0

  const verifyTools = new Set(["look_at", "process", "grep", "read", "verify"])

  for (const session of report.sessions) {
    for (const msg of session.messages) {
      totalMessages++
      if (msg.info.role === "assistant") {
        for (const part of msg.parts) {
          if (part.type === "reasoning") hasReasoning = true
          if (part.type === "tool") {
            totalToolCalls++
            if (part.state?.status === "completed") completedToolCalls++
            if (part.state?.status === "error") errorToolCalls++
            if (part.tool === "edit" || part.tool === "write") editCount++
            if (verifyTools.has(part.tool || "")) hasVerification = true
            if (part.tool === "read") readCount++
          }
        }
      }
    }
  }

  const validityRate = totalToolCalls > 0 ? completedToolCalls / totalToolCalls : 1
  const explorationRatio = editCount > 0 ? readCount / editCount : readCount > 0 ? 1 : 0

  const reasoningAlignment = hasReasoning ? 8 : 4
  const processQuality = Math.min(
    10,
    Math.round(
      validityRate * 4 +
        (explorationRatio > 0.5 ? 2 : 0) +
        (hasReasoning ? 2 : 0) +
        (errorToolCalls === 0 ? 1 : 0) +
        (totalMessages > 5 ? 1 : 0),
    ),
  )
  const hallucinationRisk = Math.max(
    1,
    5 - Math.round(validityRate * 2 + (hasVerification ? 2 : 0) + (explorationRatio > 0.3 ? 1 : 0)),
  )
  const luckyPassRisk = !hasVerification && totalToolCalls > 3 ? 7 : 3
  const verificationAdequacy = hasVerification ? 7 : 2
  const trainingSuitability = Math.min(
    10,
    Math.max(
      1,
      Math.round(
        processQuality * 0.4 +
          (hasReasoning ? 2 : 0) +
          (hasVerification ? 1 : 0) +
          (validityRate > 0.8 ? 1 : 0) +
          (totalToolCalls > 3 ? 1 : 0) +
          (totalMessages > 5 ? 1 : 0),
      ),
    ),
  )

  return {
    enabled: true,
    scores: {
      reasoningAlignment,
      processQuality,
      hallucinationRisk,
      luckyPassRisk,
      verificationAdequacy,
      trainingSuitability,
    },
    summary:
      `Trajectory critique: ${totalMessages} messages, ${totalToolCalls} tool calls ` +
      `(${completedToolCalls} completed, ${errorToolCalls} errors). ` +
      `Reasoning: ${hasReasoning ? "present" : "absent"}. ` +
      `Verification: ${hasVerification ? "present" : "absent"}. ` +
      `Training suitability score: ${trainingSuitability}/10.`,
    modelID: config.modelID,
  }
}
