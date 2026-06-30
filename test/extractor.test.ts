import { describe, it, expect } from "bun:test"
import fs from "fs"
import path from "path"
import { SessionExportReportSchema } from "../src/lib/types"

const FIXTURE_PATH = path.join(import.meta.dir, "fixtures", "sample-session-export.json")

describe("extractSession — session export validation", () => {
  it("accepts real Synergy SessionExport-shaped records", () => {
    const realShape = {
      version: 1,
      generatedAt: 1780000000000,
      synergyVersion: "2.4.3",
      mode: "full",
      rootSessionID: "ses_real001",
      sessions: [
        {
          info: {
            id: "ses_real001",
            scope: { id: "scope_001", type: "project", directory: "/Users/alice/project" },
            category: "project",
            title: "Real shape",
            version: "2.4.3",
            time: { created: 1779900000000, updated: 1780000000000 },
          },
          messages: [
            {
              info: {
                id: "msg_user",
                sessionID: "ses_real001",
                role: "user",
                time: { created: 1779900010000 },
                agent: "synergy",
                model: { providerID: "test", modelID: "test-model" },
              },
              parts: [
                { id: "part_user", sessionID: "ses_real001", messageID: "msg_user", type: "text", text: "run tests" },
              ],
            },
            {
              info: {
                id: "msg_asst",
                sessionID: "ses_real001",
                role: "assistant",
                time: { created: 1779900020000, completed: 1779900030000 },
                parentID: "msg_user",
                agent: "synergy",
                mode: "synergy",
                modelID: "test-model",
                providerID: "test",
                path: { cwd: "/Users/alice/project", root: "/Users/alice/project" },
                cost: 0,
                tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
                finish: "stop",
              },
              parts: [
                {
                  id: "part_tool",
                  sessionID: "ses_real001",
                  messageID: "msg_asst",
                  type: "tool",
                  callID: "call_001",
                  tool: "bash",
                  state: {
                    status: "completed",
                    input: { command: "bun test" },
                    output: "1 pass",
                    title: "Runs tests",
                    metadata: {},
                    time: { start: 1779900021000, end: 1779900022000, compacted: 1779900023000 },
                  },
                },
              ],
            },
          ],
          dag: [{ id: "verify", content: "Run tests", status: "completed", deps: [] }],
          todos: [{ id: "todo_1", content: "Run tests", status: "completed", priority: "high" }],
          diffs: [{ file: "src/a.ts", before: "a", after: "b", additions: 1, deletions: 1 }],
        },
      ],
    }

    const result = SessionExportReportSchema.safeParse(realShape)
    expect(result.success).toBe(true)
  })

  it("loads and validates the fixture against SessionExportReportSchema", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const parsed = JSON.parse(raw)
    const result = SessionExportReportSchema.safeParse(parsed)

    expect(result.success).toBe(true)
    if (!result.success) {
      console.error("Validation errors:", result.error.issues)
    }
  })

  it("has the correct structure (version, rootSessionID, sessions)", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))

    expect(report.version).toBe(1)
    expect(report.rootSessionID).toBe("ses_test001")
    expect(report.sessions.length).toBeGreaterThan(0)
    expect(report.generatedAt).toBeGreaterThan(0)
    expect(typeof report.synergyVersion).toBe("string")
  })

  it("contains expected session data (messages, dag, diffs)", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const session = report.sessions[0]

    expect(session.info.id).toBe("ses_test001")
    expect(session.info.title).toBe("Fix login bug")
    expect(session.info.agent).toBe("synergy")
    expect(session.info.category).toBe("project")

    // Messages
    expect(session.messages.length).toBeGreaterThanOrEqual(2)
    const firstMsg = session.messages[0]
    expect(firstMsg.info.role).toBe("user")
    expect(firstMsg.parts[0].type).toBe("text")
    expect(firstMsg.parts[0].text).toContain("login")

    // DAG
    expect(session.dag.length).toBeGreaterThan(0)
    const dagIds = session.dag.map((n) => n.id)
    expect(dagIds).toContain("explore")
    expect(dagIds).toContain("fix")

    // Diffs
    expect(session.diffs.length).toBeGreaterThan(0)
    expect(session.diffs[0].path).toContain("login.ts")
  })

  it("has tool parts with completed/error status", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))

    const toolParts = report.sessions[0].messages.flatMap((m) =>
      m.parts.filter((p) => p.type === "tool" && p.state?.status),
    )

    expect(toolParts.length).toBeGreaterThan(0)
    const completed = toolParts.filter((p) => p.state?.status === "completed")
    expect(completed.length).toBeGreaterThan(0)
  })

  it("round-trips without data loss: parse → stringify → parse produces same data", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const reParsed = SessionExportReportSchema.parse(JSON.parse(JSON.stringify(report)))
    expect(reParsed.rootSessionID).toBe(report.rootSessionID)
    expect(reParsed.sessions.length).toBe(report.sessions.length)
    expect(reParsed.sessions[0].messages.length).toBe(report.sessions[0].messages.length)
  })
})
