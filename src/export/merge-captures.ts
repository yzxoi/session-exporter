import type {
  SessionExportReport,
  ToolOutputCapture,
  SystemPromptCapture,
  TurnMetadataCapture,
  SystemPromptStatus,
} from "../lib/types"

/**
 * Merge captured tool outputs into the export report.
 * For each captured tool call output, find the corresponding part in the report
 * and replace/supplement its output if the report has a pruned/compacted version.
 */
export function mergeToolCaptures(report: SessionExportReport, captures: ToolOutputCapture[]): SessionExportReport {
  const capturesBySession = new Map<string, ToolOutputCapture[]>()
  for (const cap of captures) {
    const existing = capturesBySession.get(cap.sessionID) || []
    existing.push(cap)
    capturesBySession.set(cap.sessionID, existing)
  }

  const sessions = report.sessions.map((session) => {
    const sessionCaptures = capturesBySession.get(session.info.id) || []
    if (sessionCaptures.length === 0) return session

    const messages = session.messages.map((msg) => ({
      ...msg,
      parts: msg.parts.map((part) => {
        if (part.type === "tool") {
          const callID = part.callID ?? part.id
          const capture = sessionCaptures.find((c) => c.callID === callID || (!callID && c.tool === part.tool))
          if (capture && part.state?.time?.compacted) {
            return {
              ...part,
              state: {
                ...part.state,
                output: capture.output,
                time: { ...part.state.time, compacted: false },
              },
            }
          }
        }
        return part
      }),
    }))

    return { ...session, messages }
  })

  return { ...report, sessions }
}

/**
 * Get the system prompt status from captures for a session.
 */
export function getSystemPromptStatus(
  sessionID: string,
  captures: SystemPromptCapture[],
  report: SessionExportReport,
): { status: SystemPromptStatus; text: string } {
  const sessionCaptures = captures.filter((c) => c.sessionID === sessionID).sort((a, b) => a.timestamp - b.timestamp)

  if (sessionCaptures.length === 0) {
    return {
      status: "unavailable",
      text: "System prompt not captured at runtime.\nThe `experimental.chat.system.transform` hook did not associate any snapshots with this session.\nSystem prompts are dynamically assembled and cannot be reconstructed after the fact.",
    }
  }

  const allPrompts = sessionCaptures.map((c) => c.system.join("\n"))
  const unique = [...new Set(allPrompts)]

  if (unique.length === 1) {
    return { status: "captured", text: unique[0] }
  }

  // Multiple different prompt snapshots — partial coverage
  const text = unique
    .map((p, i) => `--- System Prompt Snapshot ${i + 1} (from ${sessionCaptures[i]?.timestamp}) ---\n${p}`)
    .join("\n\n")
  return { status: "partial", text }
}
