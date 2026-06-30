import type { SessionExportReport } from "../lib/types"

/**
 * Format the session export as raw JSONL (one line per message).
 * This is the highest-fidelity format preserving all parts.
 */
export function formatRaw(report: SessionExportReport): string {
  const lines: string[] = []

  for (const session of report.sessions) {
    for (const msg of session.messages) {
      const entry = {
        sessionID: report.rootSessionID,
        subSessionID: session.info.id,
        messageID: msg.info.id,
        role: msg.info.role,
        title: msg.info.title,
        created: msg.info.created ?? msg.info.time?.created,
        parts: msg.parts,
        metadata: msg.info.metadata,
      }
      lines.push(JSON.stringify(entry))
    }
  }

  return lines.join("\n")
}
