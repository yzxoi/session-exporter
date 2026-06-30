import type { PluginCLICommand } from "@ericsanchezok/synergy-plugin"
import { ExportIndexManager } from "../export/writer"
import { exportSession } from "../tools/export-session"

export function createExportCommand(client: any, configManager: any): PluginCLICommand {
  return {
    description: "Export one or more sessions to training data.",
    options: {
      sessionID: { type: "string", description: "Session ID to export", required: true },
      force: { type: "boolean", description: "Force re-export even if duplicate exists" },
      format: { type: "string", description: "Comma-separated formats: adp,sharegpt,raw" },
      critique: { type: "boolean", description: "Run LLM critique" },
    },
    async execute(args: Record<string, any>): Promise<string> {
      const sessionID = args.sessionID as string
      if (!sessionID) return "Error: --sessionID is required."

      const formats = args.format
        ? ((args.format as string).split(",").map((f: string) => f.trim()) as ("adp" | "sharegpt" | "raw")[])
        : undefined

      const config = configManager.get()
      const exportDir = await configManager.getFullExportDirectory()
      return exportSession(client, sessionID, config, exportDir, {
        formats,
        force: args.force as boolean,
        runCritique: args.critique as boolean,
      })
    },
  }
}

export function createListCommand(configManager: any): PluginCLICommand {
  return {
    description: "List exported sessions.",
    options: {
      limit: { type: "number", description: "Max results" },
      quality: { type: "string", description: "Filter by quality tier" },
    },
    async execute(args: Record<string, any>): Promise<string> {
      const exportDir = await configManager.getFullExportDirectory()
      const indexManager = new ExportIndexManager(exportDir)
      const list = await indexManager.list(args.limit as number | undefined, args.quality as any)
      return JSON.stringify(list, null, 2)
    },
  }
}

export function createConfigCommand(configManager: any): PluginCLICommand {
  return {
    description: "Manage exporter configuration.",
    options: {
      action: { type: "string", description: "get or set", required: true },
      key: { type: "string", description: "Config key (dot-separated)" },
      value: { type: "string", description: "JSON value to set" },
    },
    async execute(args: Record<string, any>): Promise<string> {
      if (args.action === "set") {
        if (!args.key || args.value === undefined) return "Error: --key and --value required for set."
        let parsed: unknown
        try {
          parsed = JSON.parse(args.value as string)
        } catch {
          parsed = args.value
        }
        await configManager.setKey(args.key as string, parsed)
        return `Set ${args.key} = ${JSON.stringify(parsed)}`
      }
      if (args.key) return JSON.stringify(configManager.getKey(args.key as string), null, 2)
      return JSON.stringify(configManager.get(), null, 2)
    },
  }
}
