import type { SessionExportReport, Tier1Report } from "../lib/types"

/**
 * Tier 1 deterministic quality checks.
 * These are purely mechanical — they count, detect, and flag without interpretation.
 */
export function runTier1(report: SessionExportReport): Tier1Report {
  let messageCount = 0
  let completedToolCalls = 0
  let errorToolCalls = 0
  let hasPrunedToolOutputs = false
  let finalAssistantError = false
  let lastFinishStatus: string | null = null

  // Track repeated identical tool calls
  const toolCallSequence: string[] = []
  let repeatedIdenticalToolCalls = 0

  for (const session of report.sessions) {
    for (const msg of session.messages) {
      messageCount++

      if (msg.info.role === "assistant") {
        lastFinishStatus = (msg.info as any).finish ?? lastFinishStatus
        if ((msg.info as any).error) finalAssistantError = true
      }

      for (const part of msg.parts) {
        if (part.type === "tool") {
          if (part.state?.status === "completed") {
            completedToolCalls++

            // Detect pruned/compacted output
            if (Boolean(part.state?.time?.compacted)) {
              hasPrunedToolOutputs = true
            }

            // Track call sequence for repetition detection
            const input = part.args ?? part.state?.input ?? {}
            const callKey = `${part.tool}:${JSON.stringify(input).slice(0, 100)}`
            toolCallSequence.push(callKey)
          } else if (part.state?.status === "error") {
            errorToolCalls++
          }
        }
      }
    }
  }

  // Find repeated identical tool calls
  const seen = new Map<string, number>()
  for (const call of toolCallSequence) {
    const count = (seen.get(call) || 0) + 1
    seen.set(call, count)
    if (count > repeatedIdenticalToolCalls) {
      repeatedIdenticalToolCalls = count
    }
  }

  const totalToolCalls = completedToolCalls + errorToolCalls
  const toolCallValidityRate = totalToolCalls > 0 ? completedToolCalls / totalToolCalls : 1

  return {
    messageCount,
    completedToolCalls,
    errorToolCalls,
    toolCallValidityRate,
    assistantFinishStatus: lastFinishStatus,
    hasPrunedToolOutputs,
    repeatedIdenticalToolCalls,
    finalAssistantError,
    structurallyValid: true,
  }
}
