import fs from "fs/promises"
import path from "path"
import type { PluginConfig, SessionExportReport, QualityTier, PIIRedactionEntry } from "../lib/types"
import { extractSession } from "../export/extractor"
import { formatADP } from "../export/formatter-adp"
import { formatShareGPT } from "../export/formatter-sharegpt"
import { formatRaw } from "../export/formatter-raw"
import { AtomicWriter, ExportIndexManager } from "../export/writer"
import { mergeToolCaptures, getSystemPromptStatus } from "../export/merge-captures"
import { runTier1 } from "../quality/tier1-deterministic"
import { runTier2 } from "../quality/tier2-heuristic"
import { runQualityPipeline } from "../quality/pipeline"
import { redactPII } from "../privacy/pii-redaction"
import { checkContamination } from "../privacy/contamination"
import { getToolCaptures, getToolCapturesForSession, clearToolCapturesForSession } from "../hooks/tool-output"
import { getSystemPromptCaptures, clearSystemPromptCaptures } from "../hooks/system-prompt"
import { getTurnMetadata, clearTurnMetadata } from "../hooks/session-turn"
import { tool, type ToolResult } from "@ericsanchezok/synergy-plugin"
import type { PluginCLICommand } from "@ericsanchezok/synergy-plugin"

function sessionUpdatedAt(report: SessionExportReport): number {
  const info = report.sessions[0]?.info as any
  return info?.updated ?? info?.time?.updated ?? report.generatedAt
}

function sessionCreatedAt(report: SessionExportReport): number | undefined {
  const info = report.sessions[0]?.info as any
  return info?.created ?? info?.time?.created
}

function sessionAgent(report: SessionExportReport): string | undefined {
  const info = report.sessions[0]?.info as any
  if (typeof info?.agent === "string") return info.agent
  for (const session of report.sessions) {
    for (const message of session.messages) {
      const agent = (message.info as any)?.agent
      if (typeof agent === "string") return agent
    }
  }
}

function cloneReport(report: SessionExportReport): SessionExportReport {
  return JSON.parse(JSON.stringify(report)) as SessionExportReport
}

function redactReportPII(
  report: SessionExportReport,
  allowlist: string[],
): { report: SessionExportReport; entries: PIIRedactionEntry[] } {
  const cloned = cloneReport(report)
  const entries: PIIRedactionEntry[] = []

  function visit(value: unknown, fieldPath: string): unknown {
    if (typeof value === "string") {
      const redacted = redactPII(value, fieldPath, undefined, undefined, allowlist)
      entries.push(...redacted.entries)
      return redacted.redacted
    }
    if (Array.isArray(value)) {
      return value.map((item, index) => visit(item, `${fieldPath}.${index}`))
    }
    if (value && typeof value === "object") {
      const object = value as Record<string, unknown>
      for (const key of Object.keys(object)) {
        object[key] = visit(object[key], fieldPath ? `${fieldPath}.${key}` : key)
      }
    }
    return value
  }

  visit(cloned, "report")
  return { report: cloned, entries }
}

/**
 * Run the full export pipeline for a session.
 */
export async function exportSession(
  client: { export: { download: Function } },
  sessionID: string,
  config: PluginConfig,
  exportDir: string,
  options?: {
    formats?: ("adp" | "sharegpt" | "raw")[]
    force?: boolean
    runCritique?: boolean
    currentSessionTitle?: string
  },
): Promise<string> {
  const formats = options?.formats || ["adp", "sharegpt", "raw"]
  const force = options?.force || false
  const runCritique = options?.runCritique || false

  const writer = new AtomicWriter(exportDir)
  const indexManager = new ExportIndexManager(exportDir)
  const report = await extractSession(client, sessionID, "full")

  // Merge captured tool outputs (before compaction)
  const toolCaptures = getToolCapturesForSession(sessionID)
  let mergedReport = report
  if (toolCaptures.length > 0) {
    mergedReport = mergeToolCaptures(report, toolCaptures)
  }

  // Check for duplicates
  if (!force) {
    const updatedAt = sessionUpdatedAt(mergedReport)
    const existing = await indexManager.findDuplicate(sessionID, updatedAt, formats)
    if (existing) {
      return `Skipped duplicate export for session ${sessionID} (exported at ${new Date(existing.exportedAt).toISOString()}). Use force=true to re-export.`
    }
  }

  // PII redaction — apply to the in-memory report before writing any derived format.
  let piiRedactionCount = 0
  let piiEntries: PIIRedactionEntry[] = []
  if (config.privacy.piiRedaction.enabled) {
    const redacted = redactReportPII(mergedReport, config.privacy.piiRedaction.allowlist)
    mergedReport = redacted.report
    piiEntries = redacted.entries
    piiRedactionCount = redacted.entries.length
  }

  // Contamination check
  let contaminationResult = null
  if (config.privacy.contaminationCheck.enabled) {
    const allText = JSON.stringify(mergedReport)
    contaminationResult = checkContamination(
      allText,
      config.privacy.contaminationCheck.blocklist,
      config.quality.rejectKnownContamination,
    )
    if (contaminationResult.blocked) {
      return `Export blocked: session ${sessionID} appears contaminated with benchmark data (${contaminationResult.status}).`
    }
  }

  // Quality pipeline
  const tier1 = runTier1(mergedReport)
  const tier2 = runTier2(mergedReport, tier1, config.quality.thresholds)
  const qualityReport = runQualityPipeline(tier1, tier2, {
    critiqueEnabled: runCritique && config.quality.critique.enabled,
    rejectLuckyPass: config.quality.rejectLuckyPass,
  })

  // Check min quality tier
  const tierOrder = ["broken", "noisy", "lucky", "solid", "ideal"]
  if (tierOrder.indexOf(qualityReport.tier) < tierOrder.indexOf(config.quality.minQualityTier)) {
    return `Export skipped: session ${sessionID} quality tier "${qualityReport.tier}" is below minimum "${config.quality.minQualityTier}".`
  }

  // Write PII audit
  const piiReport = {
    redactionsApplied: piiRedactionCount,
    entries: piiEntries,
    mode: config.privacy.piiRedaction.mode,
  }

  // System prompt
  const systemPromptCaptures = getSystemPromptCaptures(sessionID)
  const { status: sysPromptStatus, text: sysPromptText } = getSystemPromptStatus(
    sessionID,
    systemPromptCaptures,
    mergedReport,
  )

  const finalSessionDir = sessionID
  const tempSessionDir = `${sessionID}.tmp.${Date.now()}`
  const finalExportPath = path.join(exportDir, finalSessionDir)
  const tempExportPath = path.join(exportDir, tempSessionDir)

  try {
    // Write manifest
    await writer.writeJSON(`${tempSessionDir}/manifest.json`, {
      sessionID,
      exportedAt: Date.now(),
      generatedAt: mergedReport.generatedAt,
      sessionTitle: options?.currentSessionTitle || mergedReport.sessions[0]?.info?.title,
      agent: sessionAgent(mergedReport),
      category: mergedReport.sessions[0]?.info?.category,
      formats,
      qualityTier: qualityReport.tier,
    })

    // Write quality report
    await writer.writeJSON(`${tempSessionDir}/quality_report.json`, qualityReport)

    // Write PII audit
    await writer.writeJSON(`${tempSessionDir}/pii_audit.json`, piiReport)

    // Write contamination check
    if (contaminationResult) {
      await writer.writeJSON(`${tempSessionDir}/contamination_check.json`, contaminationResult)
    }

    // Write raw session export
    await writer.writeJSON(`${tempSessionDir}/session_export.raw.json`, mergedReport)

    // Write system prompt with status header
    let sysPromptContent = `# System Prompt Capture\n\n**Status:** ${sysPromptStatus}\n\n`
    if (sysPromptStatus === "partial") {
      sysPromptContent += `**Note:** System prompt was captured across ${systemPromptCaptures.length} snapshot(s), varying across turns.\n\n`
    }
    sysPromptContent += sysPromptText
    await writer.writeFile(`${tempSessionDir}/system_prompt_captured.md`, sysPromptContent)

    // Write tool output captures
    if (toolCaptures.length > 0) {
      await writer.writeFile(
        `${tempSessionDir}/tool_output_capture.jsonl`,
        toolCaptures.map((c) => JSON.stringify(c)).join("\n"),
      )
    }

    // Write session info
    await writer.writeJSON(`${tempSessionDir}/session_info.json`, {
      id: sessionID,
      title: mergedReport.sessions[0]?.info?.title,
      agent: sessionAgent(mergedReport),
      category: mergedReport.sessions[0]?.info?.category,
      created: sessionCreatedAt(mergedReport),
      updated: sessionUpdatedAt(mergedReport),
      messageCount: mergedReport.sessions.reduce((acc, s) => acc + s.messages.length, 0),
      synergyVersion: mergedReport.synergyVersion,
    })

    // Write DAG data
    if (config.output.includeDAG) {
      await writer.writeJSON(`${tempSessionDir}/dag.json`, {
        sessions: mergedReport.sessions.map((s) => ({
          sessionID: s.info.id,
          dag: s.dag,
        })),
      })
    }

    // Write diffs
    if (config.output.includeDiffs) {
      await writer.writeJSON(`${tempSessionDir}/diffs.json`, {
        sessions: mergedReport.sessions.map((s) => ({
          sessionID: s.info.id,
          diffs: s.diffs,
        })),
      })
    }

    // Write trajectory directory
    await writer.writeJSON(`${tempSessionDir}/trajectory/trajectory.adp.json`, formatADP(mergedReport))

    const shareGptConversations = formatShareGPT(
      mergedReport,
      "function-call",
      sysPromptStatus === "captured" || sysPromptStatus === "partial" ? sysPromptText : undefined,
    )
    await writer.writeJSON(`${tempSessionDir}/trajectory/sft.sharegpt.json`, shareGptConversations)

    const rawContent = formatRaw(mergedReport)
    await writer.writeFile(`${tempSessionDir}/trajectory/raw_messages.jsonl`, rawContent)

    await fs.rm(finalExportPath, { recursive: true, force: true })
    await fs.rename(tempExportPath, finalExportPath)

    // Update export index only after final directory is in place.
    const entry = {
      sessionID,
      exportID: `${sessionID}-${Date.now()}`,
      exportedAt: Date.now(),
      sessionUpdatedAt: sessionUpdatedAt(mergedReport),
      title: options?.currentSessionTitle || mergedReport.sessions[0]?.info?.title,
      agent: sessionAgent(mergedReport),
      category: mergedReport.sessions[0]?.info?.category,
      messageCount: mergedReport.sessions.reduce((acc, s) => acc + s.messages.length, 0),
      toolCallCount: tier1.completedToolCalls,
      qualityTier: qualityReport.tier,
      formats,
      path: finalSessionDir,
      status: "completed" as const,
    }
    await indexManager.upsertEntry(entry)

    // Clear captured data for this session
    clearToolCapturesForSession(sessionID)
    clearSystemPromptCaptures(sessionID)
    clearTurnMetadata(sessionID)

    return `Exported session ${sessionID} to ${finalExportPath} (quality: ${qualityReport.tier})`
  } catch (error) {
    await fs.rm(tempExportPath, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}

/**
 * Implement the export_session agent tool definition.
 */
export function createExportSessionTool(client: any, configManager: any) {
  return {
    description: "Export a Synergy session as training data in ADP, ShareGPT, and raw JSONL formats.",
    args: {
      sessionID: tool.schema
        .string()
        .optional()
        .describe("Session ID to export. If omitted, exports the current session."),
      formats: tool.schema
        .array(tool.schema.enum(["adp", "sharegpt", "raw"]))
        .optional()
        .describe("Output formats"),
      force: tool.schema.boolean().optional().describe("Force re-export even if duplicate exists"),
      runCritique: tool.schema.boolean().optional().describe("Run LLM critique on the exported trajectory"),
    },
    async execute(args: Record<string, any>, context: any): Promise<ToolResult> {
      const sessionID = args.sessionID || context.sessionID
      if (!sessionID) {
        return { output: "Error: sessionID is required and could not be determined from context." }
      }

      const config = configManager.get()
      const exportDir = await configManager.getFullExportDirectory()
      const result = await exportSession(client, sessionID, config, exportDir, {
        formats: args.formats,
        force: args.force,
        runCritique: args.runCritique,
      })

      return { output: result }
    },
  }
}

/**
 * Implement the list_exports agent tool definition.
 */
export function createListExportsTool(configManager: any) {
  return {
    description: "List previously exported sessions.",
    args: {
      limit: tool.schema.number().optional().describe("Maximum number of exports to list"),
      qualityTier: tool.schema
        .enum(["ideal", "solid", "lucky", "noisy", "broken"])
        .optional()
        .describe("Filter by quality tier"),
      sessionID: tool.schema.string().optional().describe("Filter by session ID"),
    },
    async execute(args: Record<string, any>): Promise<ToolResult> {
      const exportDir = await configManager.getFullExportDirectory()
      const indexManager = new ExportIndexManager(exportDir)
      let list = await indexManager.list(args.limit, args.qualityTier)
      if (args.sessionID) list = list.filter((entry) => entry.sessionID === args.sessionID)
      return { output: JSON.stringify(list, null, 2) }
    },
  }
}

/**
 * Implement the export_config agent tool definition.
 */
export function createExportConfigTool(configManager: any) {
  return {
    description: "View or update session exporter configuration.",
    args: {
      action: tool.schema.enum(["view", "set"]).describe("View or set configuration"),
      key: tool.schema.string().optional().describe("Config key (dot-separated, e.g. 'output.directory')"),
      value: tool.schema.unknown().optional().describe("JSON value to set"),
    },
    async execute(args: Record<string, any>): Promise<ToolResult> {
      if (args.action === "set") {
        if (!args.key || args.value === undefined) {
          return { output: "Error: key and value are required for set action." }
        }
        let parsed: unknown
        if (typeof args.value === "string") {
          try {
            parsed = JSON.parse(args.value)
          } catch {
            parsed = args.value
          }
        } else {
          parsed = args.value
        }
        await configManager.setKey(args.key, parsed)
        return { output: `Set config ${args.key} = ${JSON.stringify(parsed)}` }
      }

      // View
      if (args.key) {
        const val = configManager.getKey(args.key)
        return { output: JSON.stringify(val, null, 2) }
      }
      return { output: JSON.stringify(configManager.get(), null, 2) }
    },
  }
}
