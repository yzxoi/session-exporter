import type { PluginDescriptor, PluginHooks, PluginInput } from "@ericsanchezok/synergy-plugin"
import { tool } from "@ericsanchezok/synergy-plugin"
import { ConfigManager } from "./config/schema"
import { handleEvent, setAutoExportHandler } from "./hooks/events"
import { handleToolExecuteAfter } from "./hooks/tool-output"
import { handleSystemPromptTransform } from "./hooks/system-prompt"
import { handleSessionTurnAfter } from "./hooks/session-turn"
import { createExportSessionTool, createListExportsTool, createExportConfigTool } from "./tools/export-session"
import { createExportCommand, createListCommand, createConfigCommand } from "./cli/export"
import { AutoExportManager } from "./auto-export/index"

async function init(input: PluginInput): Promise<PluginHooks> {
  const { client, config, cache } = input

  // Initialize config manager
  const configManager = new ConfigManager(config)
  const pluginConfig = await configManager.load()

  // Create auto-export manager (will be wired to events)
  const autoExportManager = new AutoExportManager(client, configManager, pluginConfig)

  // Set auto-export handler for event hook
  setAutoExportHandler(async (event) => {
    if (event.sessionID) {
      await autoExportManager.handleEvent(event as { type: string; sessionID: string })
    }
  })

  // Create tool definitions using the SDK helper
  const exportSessionToolDef = createExportSessionTool(client, configManager)
  const listExportsToolDef = createListExportsTool(configManager)
  const exportConfigToolDef = createExportConfigTool(configManager)

  return {
    // Agent tools
    tool: {
      export_session: tool(exportSessionToolDef as any),
      list_exports: tool(listExportsToolDef as any),
      export_config: tool(exportConfigToolDef as any),
    },

    // CLI commands
    cli: {
      export: createExportCommand(client, configManager),
      list: createListCommand(configManager),
      config: createConfigCommand(configManager),
    },

    // Event hook — routes session.status/idle to auto-export
    event: async (input: { event: any }): Promise<void> => {
      await handleEvent(input as any)
    },

    // Tool output capture hook
    "tool.execute.after": async (
      input: { tool: string; sessionID: string; callID: string },
      output: { title: string; output: string; metadata: any },
    ): Promise<void> => {
      await handleToolExecuteAfter(input, output)
    },

    // System prompt capture hook (observer only — does NOT mutate)
    "experimental.chat.system.transform": async (input: {}, output: { system: string[] }): Promise<void> => {
      await handleSystemPromptTransform(input, output)
    },

    // Session turn observer hook
    "session.turn.after": async (input: {
      sessionID: string
      userMessageID: string
      assistantMessageID: string
      assistant: any
      finish?: string
      error?: unknown
    }): Promise<void> => {
      await handleSessionTurnAfter(input)
    },

    // Cleanup on plugin unload
    dispose: async (): Promise<void> => {
      autoExportManager.dispose()
    },
  }
}

const plugin: PluginDescriptor = {
  id: "session-exporter",
  name: "Session Exporter",
  init,
}

export default plugin
