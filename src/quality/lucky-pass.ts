import type { Tier2Report } from "../lib/types"

/**
 * Lucky Pass detector — identifies trajectories where success appears
 * to come from luck rather than systematic reasoning.
 *
 * Indicators:
 * 1. No verification attempts despite multiple tool calls
 * 2. Repeated identical tool calls with errors
 * 3. No exploration before editing
 * 4. Single-shot "try it and it worked" pattern
 * 5. Regression cycles (same error repeated without change)
 */
export function detectLuckyPass(tier2: Tier2Report): {
  isLucky: boolean
  score: number
  reasons: string[]
} {
  const reasons: string[] = []
  let score = tier2.luckyPassRiskScore

  if (tier2.verificationAttemptCount === 0 && (tier2.toolDiversity > 1 || tier2.stepEfficiency < 0.5)) {
    if (tier2.explorationBeforeEditRatio < 0.3) {
      reasons.push("No verification with minimal exploration — results may be lucky")
      score += 3
    }
  }

  if (tier2.errorRecoveryPatterns === 0 && tier2.luckyPassRiskScore >= 2) {
    // Could have errors without recovery, or very clean runs
  }

  if (tier2.explorationBeforeEditRatio < 0.1 && tier2.toolDiversity > 0) {
    reasons.push("Very low exploration-to-edit ratio — may have skipped necessary analysis")
    score += 1
  }

  if (tier2.luckyPassRiskScore >= 4) {
    reasons.push("Multiple high-risk indicators suggest potential lucky pass")
  }

  return {
    isLucky: score >= 4,
    score,
    reasons,
  }
}
