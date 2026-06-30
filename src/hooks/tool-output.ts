import type { ToolOutputCapture } from "../lib/types"
import fs from "fs/promises"

/**
 * In-memory store for captured tool outputs.
 * These are written to the export directory when an export is triggered.
 */
const toolCaptureStore: ToolOutputCapture[] = []
const MAX_CAPTURES_BEFORE_FLUSH = 1000

/**
 * Handle tool.execute.after hook — capture tool output before compaction.
 */
export function handleToolExecuteAfter(
  input: { tool: string; sessionID: string; callID: string },
  output: { title: string; output: string; metadata: any },
): Promise<void> {
  const capture: ToolOutputCapture = {
    tool: input.tool,
    sessionID: input.sessionID,
    callID: input.callID,
    title: output.title,
    output: output.output,
    metadata: output.metadata,
    capturedAt: Date.now(),
  }

  toolCaptureStore.push(capture)

  // Emit event for flush if buffer is getting large
  if (toolCaptureStore.length >= MAX_CAPTURES_BEFORE_FLUSH) {
    // The flush is handled by the export pipeline, which reads from getToolCaptures()
    emitFlushNeeded()
  }

  return Promise.resolve()
}

function emitFlushNeeded(): void {
  // This is a signal placeholder. The actual flush happens
  // in the auto-export pipeline when exporting a session.
  // We just need the store to be available.
}

/**
 * Get all captured tool outputs.
 */
export function getToolCaptures(): ToolOutputCapture[] {
  return [...toolCaptureStore]
}

/**
 * Get tool captures for a specific session.
 */
export function getToolCapturesForSession(sessionID: string): ToolOutputCapture[] {
  return toolCaptureStore.filter((c) => c.sessionID === sessionID)
}

/**
 * Clear tool captures for a session (after they've been merged into an export).
 */
export function clearToolCapturesForSession(sessionID: string): void {
  const remaining = toolCaptureStore.filter((c) => c.sessionID !== sessionID)
  toolCaptureStore.length = 0
  toolCaptureStore.push(...remaining)
}

/**
 * Flush captured tool outputs to a cache file.
 */
export async function flushToolCaptures(cacheDir: string): Promise<void> {
  if (toolCaptureStore.length === 0) return
  const data = toolCaptureStore.map((c) => JSON.stringify(c)).join("\n") + "\n"
  await fs.writeFile(`${cacheDir}/tool-captures.jsonl`, data, "utf-8")
  toolCaptureStore.length = 0
}
