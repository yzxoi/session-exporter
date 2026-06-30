import type {
  SessionExportReport,
  SessionData,
  MessageWithParts,
  Part,
  ADPEntry,
  ADPReport,
  ActionRole,
  ActionType,
  ActionKind,
} from "../lib/types"

/**
 * Map a Synergy tool name to an ActionKind
 */
function classifyTool(tool?: string): ActionKind {
  if (!tool) return "other"
  const t = tool.toLowerCase()
  if (["read", "grep", "glob", "file_search", "webfetch", "scan_document"].includes(t)) return "explore"
  if (["edit", "write", "create"].includes(t)) return "edit"
  if (["bash", "shell"].includes(t) || t.startsWith("plugin__")) return "write"
  if (["dagwrite", "dagpatch", "dagread"].includes(t)) return "plan"
  if (["task"].includes(t)) return "delegate"
  if (["search", "arxiv_search", "websearch"].includes(t)) return "search"
  if (["look_at", "inspect", "review"].includes(t)) return "verify"
  return "other"
}

/**
 * Convert a Part to an ADP entry
 */
function toolInput(part: Part): Record<string, unknown> {
  return part.args ?? part.state?.input ?? {}
}

function timeStart(part: Part): number | undefined {
  return part.state?.time?.start ?? part.state?.time?.started
}

function timeEnd(part: Part): number | undefined {
  return part.state?.time?.end ?? part.state?.time?.completed
}

function partToADPEntry(part: Part, role: string, sessionID: string): ADPEntry[] {
  const entries: ADPEntry[] = []

  if (part.type === "text" || part.type === "content") {
    entries.push({
      role: role as ActionRole,
      type: "text",
      kind: "other" as ActionKind,
      content: part.text || "",
      metadata: { partID: part.id },
      timestamp: Date.now(),
    })
  }

  if (part.type === "reasoning") {
    entries.push({
      role: "assistant" as ActionRole,
      type: "reasoning" as ActionType,
      kind: "other" as ActionKind,
      content: part.text || "",
      metadata: { partID: part.id, reasoning: true },
      timestamp: Date.now(),
    })
  }

  if (part.type === "tool") {
    const isCompleted = part.state?.status === "completed"
    const isError = part.state?.status === "error"
    const toolName = part.tool || part.name || "unknown"
    const kind = classifyTool(toolName)

    const input = toolInput(part)
    entries.push({
      role: "assistant" as ActionRole,
      type: "tool_call" as ActionType,
      kind,
      content: JSON.stringify(input),
      tool: toolName,
      toolArgs: input,
      metadata: { partID: part.id, callID: part.callID ?? part.id },
      timestamp: timeStart(part),
    })

    if (isError) {
      entries.push({
        role: "tool" as ActionRole,
        type: "error" as ActionType,
        kind,
        content: part.state?.error || "Unknown error",
        tool: toolName,
        toolError: part.state?.error,
        metadata: { partID: part.id },
        timestamp: timeEnd(part),
      })
    } else if (isCompleted) {
      entries.push({
        role: "tool" as ActionRole,
        type: "tool_result" as ActionType,
        kind,
        content: part.state?.output || "",
        tool: toolName,
        toolResult: part.state?.output,
        metadata: { partID: part.id, compacted: part.state?.time?.compacted },
        timestamp: timeEnd(part),
      })
    } else {
      // Running or pending tool call
      entries.push({
        role: "tool" as ActionRole,
        type: "observation" as ActionType,
        kind,
        content: `[Tool status: ${part.state?.status || "unknown"}]`,
        tool: toolName,
        metadata: { partID: part.id, status: part.state?.status },
        timestamp: Date.now(),
      })
    }
  }

  return entries
}

/**
 * Convert the full export report to ADP format.
 */
export function formatADP(report: SessionExportReport): ADPReport {
  const trajectory: ADPEntry[] = []
  const rootSession = report.sessions[0]
  let toolCallCount = 0

  for (const session of report.sessions) {
    for (const msg of session.messages) {
      const role = msg.info.role as ActionRole
      for (const part of msg.parts) {
        if (part.type === "tool") toolCallCount++
        const entries = partToADPEntry(part, role, session.info.id)
        trajectory.push(...entries)
      }
    }
  }

  return {
    schema: "adp-v1",
    sessionID: report.rootSessionID,
    generatedAt: report.generatedAt,
    trajectory,
    metadata: {
      sessionTitle: rootSession?.info?.title,
      agent: rootSession?.info?.agent,
      category: rootSession?.info?.category,
      messageCount: trajectory.length,
      toolCallCount,
    },
  }
}

/**
 * JSON Schema for ADP validation.
 */
export const ADP_JSON_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  title: "ADPv1 Trajectory",
  type: "object",
  properties: {
    schema: { type: "string", const: "adp-v1" },
    sessionID: { type: "string" },
    generatedAt: { type: "number" },
    trajectory: {
      type: "array",
      items: {
        type: "object",
        properties: {
          role: { type: "string", enum: ["user", "assistant", "tool", "system"] },
          type: { type: "string" },
          kind: { type: "string" },
          content: { type: "string" },
          tool: { type: "string" },
          toolArgs: { type: "object" },
          toolResult: { type: "string" },
          toolError: { type: "string" },
          metadata: { type: "object" },
          timestamp: { type: "number" },
        },
        required: ["role", "type", "content"],
      },
    },
    metadata: {
      type: "object",
      properties: {
        sessionTitle: { type: "string" },
        agent: { type: "string" },
        category: { type: "string" },
        messageCount: { type: "number" },
        toolCallCount: { type: "number" },
        qualityTier: { type: "string" },
      },
    },
  },
  required: ["schema", "sessionID", "generatedAt", "trajectory", "metadata"],
}
