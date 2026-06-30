import { describe, it, expect } from "bun:test"
import fs from "fs"
import path from "path"
import { SessionExportReportSchema, ADPReportSchema } from "../src/lib/types"
import { formatADP } from "../src/export/formatter-adp"

const FIXTURE_PATH = path.join(import.meta.dir, "fixtures", "sample-session-export.json")

describe("formatter-adp", () => {
  it("produces valid ADP output from fixture", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const adp = formatADP(report)

    expect(adp.schema).toBe("adp-v1")
    expect(adp.sessionID).toBe("ses_test001")
    expect(adp.generatedAt).toBeGreaterThan(0)
    expect(adp.trajectory.length).toBeGreaterThan(0)
  })

  it("validates against ADP JSON Schema", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const adp = formatADP(report)

    // Validate against Zod schema
    const result = ADPReportSchema.safeParse(adp)
    expect(result.success).toBe(true)
  })

  it("maps user text to user/text action entries", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const adp = formatADP(report)

    const userTextActions = adp.trajectory.filter((e) => e.role === "user" && e.type === "text")
    expect(userTextActions.length).toBeGreaterThan(0)
    expect(userTextActions[0].content).toContain("login")
  })

  it("maps completed tool calls to assistant/tool_call and tool/tool_result entries", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const adp = formatADP(report)

    const toolCalls = adp.trajectory.filter((e) => e.type === "tool_call")
    const toolResults = adp.trajectory.filter((e) => e.type === "tool_result")

    expect(toolCalls.length).toBeGreaterThan(0)
    expect(toolResults.length).toBeGreaterThan(0)

    // Check tool calls have tool name and args
    for (const tc of toolCalls) {
      expect(tc.role).toBe("assistant")
      expect(tc.tool).toBeTruthy()
    }

    // Check tool results come from specific tools
    const toolNames = toolCalls.map((tc) => tc.tool)
    expect(toolNames).toContain("grep")
    expect(toolNames).toContain("read")
    expect(toolNames).toContain("edit")
  })

  it("maps reasoning parts to assistant/reasoning entries", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const adp = formatADP(report)

    const reasoningEntries = adp.trajectory.filter((e) => e.type === "reasoning")
    expect(reasoningEntries.length).toBeGreaterThan(0)
    expect(reasoningEntries[0].role).toBe("assistant")
    expect(reasoningEntries[0].content).toContain("email")
  })

  it("contains metadata with session info and tool call count", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const adp = formatADP(report)

    expect(adp.metadata.sessionTitle).toBe("Fix login bug")
    expect(adp.metadata.agent).toBe("synergy")
    expect(adp.metadata.messageCount).toBeGreaterThan(0)
    expect(adp.metadata.toolCallCount).toBeGreaterThan(0)
  })
})
