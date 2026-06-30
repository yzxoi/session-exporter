import type { SessionExportReport } from "../lib/types"
import type { ShareGPTConversation, ShareGPTMessage } from "../lib/types"

/**
 * Format a session export as ShareGPT / OpenAI-function-call style conversations.
 *
 * Two representation modes:
 * - "function-call": Uses OpenAI-style tool_calls in the assistant message
 * - "text-tags": Uses XML-style text tags for trainers that don't support tool_calls
 *
 * The chosen mode is "function-call" which targets Axolotl's ShareGPT loader.
 */
export function formatShareGPT(
  report: SessionExportReport,
  mode: "function-call" | "text-tags" = "function-call",
  systemPrompt?: string,
): ShareGPTConversation[] {
  const conversations: ShareGPTConversation[] = []

  for (const session of report.sessions) {
    const conv = buildConversation(session.messages, report.rootSessionID, mode, systemPrompt)
    if (conv) conversations.push(conv)
  }

  return conversations
}

function buildConversation(
  messages: {
    info: { id: string; role: string }
    parts: {
      type: string
      text?: string
      tool?: string
      callID?: string
      args?: Record<string, unknown>
      state?: { status?: string; input?: Record<string, unknown>; output?: string; error?: string }
    }[]
  }[],
  sessionID: string,
  mode: "function-call" | "text-tags",
  systemPrompt?: string,
): ShareGPTConversation | null {
  const conv: ShareGPTConversation = {
    id: sessionID,
    conversations: [],
    system: systemPrompt,
  }

  for (const msg of messages) {
    if (msg.info.role === "system" || msg.info.role === "tool") continue

    if (msg.info.role === "user") {
      const text = msg.parts
        .filter((p) => p.type === "text" || p.type === "content")
        .map((p) => p.text || "")
        .join("\n")
      if (text.trim()) {
        conv.conversations.push({ from: "human", value: text })
      }
    } else if (msg.info.role === "assistant") {
      const textParts = msg.parts.filter((p) => p.type === "text" || p.type === "content")
      const reasoningParts = msg.parts.filter((p) => p.type === "reasoning")
      const toolParts = msg.parts.filter(
        (p) => p.type === "tool" && (p.state?.status === "completed" || p.state?.status === "error"),
      )

      if (mode === "function-call") {
        const text = textParts.map((p) => p.text || "").join("\n")
        const reasoning = reasoningParts.map((p) => `[reasoning]: ${p.text}`).join("\n")
        const combined = [reasoning, text].filter(Boolean).join("\n\n")

        const toolCalls = toolParts
          .filter((p) => p.tool)
          .map((p) => ({
            name: p.tool!,
            arguments: JSON.stringify(p.args ?? p.state?.input ?? {}),
            result: p.state?.status === "error" ? `[error]: ${p.state?.error}` : p.state?.output || "",
          }))

        if (combined || toolCalls.length > 0) {
          const assistantContent = combined || (toolCalls.length > 0 ? "[calls tools]" : "")

          if (toolCalls.length > 0) {
            conv.conversations.push({ from: "gpt", value: assistantContent })
            for (const tc of toolCalls) {
              conv.conversations.push({
                from: "tool",
                value: `[${tc.name}]\n${tc.result.slice(0, 2000)}`,
              })
            }
          } else {
            conv.conversations.push({ from: "gpt", value: assistantContent })
          }
        }
      } else {
        // text-tags mode: use XML-like tags
        const parts: string[] = []
        if (reasoningParts.length > 0) {
          parts.push(`<reasoning>\n${reasoningParts.map((p) => p.text).join("\n")}\n</reasoning>`)
        }
        if (textParts.length > 0) {
          parts.push(textParts.map((p) => p.text || "").join("\n"))
        }
        for (const tp of toolParts) {
          if (tp.state?.status === "completed") {
            parts.push(`<tool name="${tp.tool}">\n${(tp.state?.output || "").slice(0, 2000)}\n</tool>`)
          } else if (tp.state?.status === "error") {
            parts.push(`<tool-error name="${tp.tool}">\n${tp.state?.error}\n</tool-error>`)
          }
        }
        if (parts.length > 0) {
          conv.conversations.push({ from: "gpt", value: parts.join("\n\n") })
        }
      }
    }
  }

  return conv.conversations.length > 0 ? conv : null
}
