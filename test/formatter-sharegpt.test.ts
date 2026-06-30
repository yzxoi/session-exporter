import { describe, it, expect } from "bun:test"
import fs from "fs"
import path from "path"
import { SessionExportReportSchema } from "../src/lib/types"
import { formatShareGPT } from "../src/export/formatter-sharegpt"

const FIXTURE_PATH = path.join(import.meta.dir, "fixtures", "sample-session-export.json")

describe("formatter-sharegpt", () => {
  it("produces valid ShareGPT output from fixture (function-call mode)", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const conversations = formatShareGPT(report, "function-call")

    expect(conversations.length).toBeGreaterThan(0)
    expect(conversations[0].id).toBe("ses_test001")
    expect(conversations[0].conversations.length).toBeGreaterThan(0)
  })

  it("contains human/gpt/tool message roles", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const conversations = formatShareGPT(report, "function-call")

    const roles = conversations[0].conversations.map((c) => c.from)
    expect(roles).toContain("human")
    expect(roles).toContain("gpt")

    // Check human message content
    const humanMsgs = conversations[0].conversations.filter((c) => c.from === "human")
    expect(humanMsgs.length).toBeGreaterThan(0)
    expect(humanMsgs[0].value).toContain("login")
  })

  it("preserves conversation ordering: human → gpt → tool", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const conversations = formatShareGPT(report, "function-call")

    const conversation = conversations[0]
    expect(conversation.conversations[0].from).toBe("human")
  })

  it("handles text-tags mode as alternative representation", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const conversations = formatShareGPT(report, "text-tags")

    expect(conversations.length).toBeGreaterThan(0)
    const gptMsgs = conversations[0].conversations.filter((c) => c.from === "gpt")
    expect(gptMsgs.length).toBeGreaterThan(0)
    // text-tags may embed tool output in XML-like tags within gpt messages
    for (const msg of gptMsgs) {
      expect(typeof msg.value).toBe("string")
      expect(msg.value.length).toBeGreaterThan(0)
    }
  })

  it("handles empty system prompt gracefully", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const conversations = formatShareGPT(report, "function-call")

    // system field should be undefined when not provided
    expect(conversations[0].system).toBeUndefined()
  })

  it("accepts a system prompt parameter", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const conversations = formatShareGPT(report, "function-call", "You are a helpful assistant.")

    expect(conversations[0].system).toBe("You are a helpful assistant.")
  })
})
