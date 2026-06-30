import type { TurnMetadataCapture } from "../lib/types"

/**
 * In-memory store for turn metadata.
 */
const turnMetadataStore: TurnMetadataCapture[] = []

/**
 * Handle session.turn.after hook — capture assistant turn metadata.
 */
export function handleSessionTurnAfter(input: {
  sessionID: string
  userMessageID: string
  assistantMessageID: string
  assistant: any
  finish?: string
  error?: unknown
}): Promise<void> {
  const capture: TurnMetadataCapture = {
    sessionID: input.sessionID,
    userMessageID: input.userMessageID,
    assistantMessageID: input.assistantMessageID,
    finish: input.finish || "stop",
    error: input.error ? String(input.error) : undefined,
    capturedAt: Date.now(),
  }

  turnMetadataStore.push(capture)

  return Promise.resolve()
}

/**
 * Get turn metadata for a session.
 */
export function getTurnMetadata(sessionID: string): TurnMetadataCapture[] {
  return turnMetadataStore.filter((c) => c.sessionID === sessionID)
}

/**
 * Clear turn metadata for a session.
 */
export function clearTurnMetadata(sessionID: string): void {
  const remaining = turnMetadataStore.filter((c) => c.sessionID !== sessionID)
  turnMetadataStore.length = 0
  turnMetadataStore.push(...remaining)
}
