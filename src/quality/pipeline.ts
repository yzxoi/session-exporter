import type { Tier1Report, Tier2Report, QualityReport, QualityTier } from "../lib/types"
import { detectLuckyPass } from "./lucky-pass"

/**
 * Run the full quality pipeline: Tier 1, Tier 2, and optional Tier 3 critique.
 */
export function runQualityPipeline(
  tier1: Tier1Report,
  tier2: Tier2Report,
  options?: {
    critiqueEnabled?: boolean
    critiqueScores?: Record<string, number>
    critiqueSummary?: string
    minQualityTier?: QualityTier
    rejectLuckyPass?: boolean
  },
): QualityReport {
  const luckyPass = detectLuckyPass(tier2)
  const tier = assignQualityTier(tier1, tier2, luckyPass)

  const report: QualityReport = {
    tier,
    tier1,
    tier2,
  }

  if (options?.critiqueEnabled || options?.critiqueScores) {
    report.critique = {
      enabled: options.critiqueEnabled ?? true,
      scores: options.critiqueScores,
      summary: options.critiqueSummary,
    }
  }

  return report
}

/**
 * Assign quality tier using an ordered severity model.
 *
 * Order (lowest → highest): broken, noisy, lucky, solid, ideal
 * The function uses a rules-based approach.
 */
function assignQualityTier(
  tier1: Tier1Report,
  tier2: Tier2Report,
  luckyPass: { isLucky: boolean; score: number },
): QualityTier {
  // Structural broken-ness
  if (!tier1.structurallyValid) return "broken"
  if (tier1.messageCount === 0) return "broken"
  if (tier1.finalAssistantError) return "noisy"
  if (tier1.errorToolCalls > tier1.completedToolCalls && tier1.completedToolCalls > 0) return "noisy"
  if (tier1.messageCount < 3) return "noisy"

  // Lucky pass
  if (luckyPass.isLucky) return "lucky"

  // Solid: reasonable tool validity, some exploration, some verification
  if (
    tier1.toolCallValidityRate >= 0.7 &&
    tier2.explorationBeforeEditRatio > 0.1 &&
    tier2.toolDiversity >= 3 &&
    tier2.dagCompletionRate >= 0.8
  ) {
    // Ideal: high validity, good verification, multiple diverse tools
    if (
      tier1.toolCallValidityRate >= 0.9 &&
      tier2.explorationBeforeEditRatio > 0.3 &&
      tier2.verificationAttemptCount >= 2 &&
      tier2.toolDiversity >= 5 &&
      tier2.errorRecoveryPatterns >= 1
    ) {
      return "ideal"
    }
    return "solid"
  }

  return "noisy"
}
