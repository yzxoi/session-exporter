import type { SessionExportReport, Tier2Report } from "../lib/types"
import type { Tier1Report } from "../lib/types"

/**
 * Tier 2 heuristic quality checks with configurable thresholds.
 *
 * These go beyond counting to analyze patterns:
 * - tool diversity
 * - exploration before edit
 * - verification attempts
 * - error recovery
 * - DAG structure
 * - step efficiency
 */
export function runTier2(
  report: SessionExportReport,
  tier1: Tier1Report,
  thresholds: {
    minToolValidityRate: number
    maxRepeatedIdenticalToolCalls: number
    missingVerificationLuckyPassWeight: number
  },
): Tier2Report {
  // Tool diversity
  const toolSet = new Set<string>()
  let explorationCalls = 0
  let editCalls = 0
  let verificationCalls = 0
  let errorRecoveryPatterns = 0
  let maxDagDepth = 0
  let maxDagFanOut = 0
  let completedDagNodes = 0
  let totalDagNodes = 0
  let observationsChanged = 0
  let totalSteps = 0
  let lastObservation = ""

  const readTools = new Set([
    "read",
    "grep",
    "glob",
    "file_search",
    "webfetch",
    "scan_document",
    "note_search",
    "note_read",
  ])
  const editTools = new Set(["edit", "write", "create"])
  const verifyTools = new Set(["look_at", "process", "inspect", "review", "verify"])

  function isVerificationCall(toolName: string, input: Record<string, unknown>): boolean {
    if (verifyTools.has(toolName)) return true
    if (toolName !== "bash") return false
    const command = typeof input.command === "string" ? input.command : ""
    return /\b(test|pytest|bun test|npm test|pnpm test|yarn test|cargo test|go test|swift test|xcodebuild test|typecheck|tsc)\b/i.test(
      command,
    )
  }

  let inErrorState = false

  for (const session of report.sessions) {
    // DAG analysis
    if (session.dag) {
      totalDagNodes += session.dag.length
      completedDagNodes += session.dag.filter((n) => n.status === "completed").length

      // Calculate depth
      const deps = new Map<string, string[]>()
      for (const node of session.dag) {
        deps.set(node.id, node.deps || [])
      }
      const depths = new Map<string, number>()
      function getDepth(id: string): number {
        if (depths.has(id)) return depths.get(id)!
        const nodeDeps = deps.get(id) || []
        if (nodeDeps.length === 0) {
          depths.set(id, 1)
          return 1
        }
        const d = 1 + Math.max(...nodeDeps.map((depId) => getDepth(depId)))
        depths.set(id, d)
        return d
      }
      for (const node of session.dag) {
        const d = getDepth(node.id)
        if (d > maxDagDepth) maxDagDepth = d
        const fanOut = node.deps ? node.deps.length : 0
        if (fanOut > maxDagFanOut) maxDagFanOut = fanOut
      }
    }

    // Message analysis
    for (const msg of session.messages) {
      for (const part of msg.parts) {
        if (part.type === "tool") {
          totalSteps++
          const toolName = part.tool || ""
          const input = part.args ?? part.state?.input ?? {}

          if (toolName) toolSet.add(toolName)
          if (readTools.has(toolName)) explorationCalls++
          if (editTools.has(toolName)) editCalls++
          if (isVerificationCall(toolName, input)) verificationCalls++

          const observation = part.state?.output ?? part.state?.error ?? ""
          if (observation && observation !== lastObservation) observationsChanged++
          if (observation) lastObservation = observation

          // Error recovery patterns
          if (part.state?.status === "error") {
            inErrorState = true
          } else if (inErrorState && part.state?.status === "completed") {
            errorRecoveryPatterns++
            inErrorState = false
          }
        }
      }
    }
  }

  const dagCompletionRate = totalDagNodes > 0 ? completedDagNodes / totalDagNodes : 1
  const explorationBeforeEditRatio = editCalls > 0 ? explorationCalls / editCalls : explorationCalls > 0 ? 1 : 0
  const stepEfficiency = totalSteps > 0 ? observationsChanged / totalSteps : 0

  // Lucky pass risk score (based on missing verification, blind retries on errors)
  let luckyPassRiskScore = 0
  if (verificationCalls === 0 && totalSteps > 5) {
    luckyPassRiskScore += thresholds.missingVerificationLuckyPassWeight
  }
  if (tier1.repeatedIdenticalToolCalls > thresholds.maxRepeatedIdenticalToolCalls) {
    luckyPassRiskScore += 1
  }
  if (tier1.toolCallValidityRate < thresholds.minToolValidityRate) {
    luckyPassRiskScore += 2
  }

  return {
    toolDiversity: toolSet.size,
    explorationBeforeEditRatio,
    verificationAttemptCount: verificationCalls,
    errorRecoveryPatterns,
    dagCompletionRate,
    dagFanOut: maxDagFanOut,
    dagDepth: maxDagDepth,
    stepEfficiency,
    luckyPassRiskScore,
  }
}
