/**
 * Store plugin reference for event handling.
 * Set during init().
 */

type AutoExportHandler = (event: { type: string; sessionID?: string }) => Promise<void>

let autoExportHandler: AutoExportHandler | null = null

export function setAutoExportHandler(handler: AutoExportHandler): void {
  autoExportHandler = handler
}

/**
 * Handle runtime bus events — routes session.status and session.idle
 * to the auto-export pipeline.
 */
export async function handleEvent(input: { event: { type: string; data?: any } }): Promise<void> {
  if (!autoExportHandler) return

  const event = input.event
  const eventType = event.type

  // Route session events to auto-export
  if (eventType === "session.status" || eventType === "session.idle") {
    const sessionID = event.data?.sessionID
    if (sessionID) {
      await autoExportHandler({ type: eventType, sessionID })
    }
  }
}
