import type { SystemPromptCapture } from "../lib/types"

/**
 * In-memory store for captured system prompts.
 */
const systemPromptStore: Map<string, SystemPromptCapture> = new Map()

/**
 * Handle experimental.chat.system.transform hook.
 * Copies the system prompt without modifying it.
 *
 * The current hook signature has empty input and output.system.
 * If session ID is unavailable from the hook runtime bridge,
 * the plugin gracefully degrades.
 */
export function handleSystemPromptTransform(
  input: {},
  output: { system: string[] },
  sessionID?: string,
): Promise<void> {
  if (!sessionID) {
    // No session ID available — we can't associate the prompt.
    // The export will mark this as "unavailable".
    return Promise.resolve()
  }

  const capture: SystemPromptCapture = {
    sessionID,
    timestamp: Date.now(),
    system: [...output.system],
  }

  systemPromptStore.set(`${sessionID}-${capture.timestamp}`, capture)

  return Promise.resolve()
}

/**
 * Get system prompt captures for a session.
 */
export function getSystemPromptCaptures(sessionID: string): SystemPromptCapture[] {
  const captures: SystemPromptCapture[] = []
  for (const [key, capture] of systemPromptStore.entries()) {
    if (key.startsWith(sessionID)) {
      captures.push(capture)
    }
  }
  return captures.sort((a, b) => a.timestamp - b.timestamp)
}

/**
 * Clear system prompt captures for a session.
 */
export function clearSystemPromptCaptures(sessionID: string): void {
  for (const key of systemPromptStore.keys()) {
    if (key.startsWith(sessionID)) {
      systemPromptStore.delete(key)
    }
  }
}
