import type { PluginConfig } from "../lib/types"

/**
 * Auto-export manager — handles debounced auto-export on session idle/status events.
 */
export class AutoExportManager {
  private debounceTimers: Map<string, ReturnType<typeof setTimeout>> = new Map()
  private exportLocks: Set<string> = new Set()
  private client: any
  private configManager: any
  private config: PluginConfig

  constructor(client: any, configManager: any, config: PluginConfig) {
    this.client = client
    this.configManager = configManager
    this.config = config
  }

  /**
   * Handle a session event (session.status or session.idle).
   * Debounces per sessionID to prevent duplicate exports.
   */
  async handleEvent(event: { type: string; sessionID: string }): Promise<void> {
    if (!this.config.autoExport.enabled) return

    const { sessionID } = event

    // Cancel existing debounce timer for this session
    const existing = this.debounceTimers.get(sessionID)
    if (existing) {
      clearTimeout(existing)
    }

    // Set new debounce timer
    const timer = setTimeout(() => {
      this.debounceTimers.delete(sessionID)
      this.runAutoExport(sessionID)
    }, this.config.autoExport.debounceMs)

    this.debounceTimers.set(sessionID, timer)
  }

  private async runAutoExport(sessionID: string): Promise<void> {
    // Session-level lock
    if (this.exportLocks.has(sessionID)) return
    this.exportLocks.add(sessionID)

    try {
      // Reload config (might have changed since init)
      this.config = await this.configManager.load()

      if (!this.config.autoExport.enabled) return

      // Apply filters
      if (!(await this.shouldAutoExport(sessionID))) return

      const exportDir = await this.configManager.getFullExportDirectory()
      const result = await exportSessionFn(this.client, sessionID, this.config, exportDir)
      console.log(`[session-exporter] Auto-exported ${sessionID}: ${result}`)
    } catch (err) {
      console.error(`[session-exporter] Auto-export failed for ${sessionID}:`, err)
    } finally {
      this.exportLocks.delete(sessionID)
    }
  }

  /**
   * Check if a session should be auto-exported based on filters.
   */
  private async shouldAutoExport(sessionID: string): Promise<boolean> {
    const filters = this.config.autoExport.filters

    try {
      const sessionResult = await this.client.session.get({ sessionID })
      const info = sessionResult?.data ?? sessionResult
      const category = info?.category
      const title = info?.title ?? ""
      const created = info?.time?.created ?? info?.created
      const updated = info?.time?.updated ?? info?.updated

      if (!filters.includeChannelSessions && category === "channel") return false
      if (filters.categories.length > 0 && category && !filters.categories.includes(category)) return false
      if (filters.excludeTitlePatterns.some((pattern) => new RegExp(pattern).test(title))) return false
      if (created && updated && updated - created < filters.minDurationMs) return false

      if (filters.minMessages > 0) {
        const estimateResult = await this.client.export.estimate({ sessionID }).catch(() => undefined)
        const estimate = estimateResult?.data ?? estimateResult
        if (typeof estimate?.messageCount === "number" && estimate.messageCount < filters.minMessages) return false
      }
    } catch {
      // If metadata lookup fails, let manual export pipeline surface the concrete error.
      return true
    }

    return true
  }

  dispose(): void {
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer)
    }
    this.debounceTimers.clear()
    this.exportLocks.clear()
  }
}

// Import here to avoid circular dependency in module init
import { exportSession as exportSessionFn } from "../tools/export-session"
