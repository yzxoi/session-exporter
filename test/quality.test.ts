import { describe, it, expect } from "bun:test"
import fs from "fs"
import path from "path"
import { SessionExportReportSchema } from "../src/lib/types"
import type { QualityTier } from "../src/lib/types"
import { runTier1 } from "../src/quality/tier1-deterministic"
import { runTier2 } from "../src/quality/tier2-heuristic"
import { runQualityPipeline } from "../src/quality/pipeline"
import { detectLuckyPass } from "../src/quality/lucky-pass"

const FIXTURE_PATH = path.join(import.meta.dir, "fixtures", "sample-session-export.json")

const DEFAULT_THRESHOLDS = {
  minToolValidityRate: 0.7,
  maxRepeatedIdenticalToolCalls: 3,
  missingVerificationLuckyPassWeight: 2,
}

describe("quality — Tier 1 deterministic checks", () => {
  it("produces a valid Tier1Report from fixture", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)

    expect(t1.messageCount).toBeGreaterThan(0)
    expect(t1.completedToolCalls).toBeGreaterThan(0)
    expect(typeof t1.toolCallValidityRate).toBe("number")
    expect(typeof t1.structurallyValid).toBe("boolean")
  })

  it("reports completion/error counts", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)

    expect(t1.completedToolCalls + t1.errorToolCalls).toBeGreaterThan(0)
    expect(t1.toolCallValidityRate).toBeGreaterThanOrEqual(0)
    expect(t1.toolCallValidityRate).toBeLessThanOrEqual(1)
  })

  it("detects pruned/compacted tool output when present", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)

    // Our fixture has no compacted outputs
    expect(t1.hasPrunedToolOutputs).toBe(false)
  })

  it("is structurally valid for a well-formed export", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)

    expect(t1.structurallyValid).toBe(true)
  })
})

describe("quality — Tier 2 heuristic checks", () => {
  it("produces a valid Tier2Report from fixture", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)
    const t2 = runTier2(report, t1, DEFAULT_THRESHOLDS)

    expect(typeof t2.toolDiversity).toBe("number")
    expect(typeof t2.explorationBeforeEditRatio).toBe("number")
    expect(typeof t2.dagCompletionRate).toBe("number")
    expect(typeof t2.dagDepth).toBe("number")
  })

  it("reports tool diversity from fixture (grep, read, edit, bash)", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)
    const t2 = runTier2(report, t1, DEFAULT_THRESHOLDS)

    expect(t2.toolDiversity).toBeGreaterThanOrEqual(4) // grep, read, edit, bash
  })

  it("reports DAG completion rate", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)
    const t2 = runTier2(report, t1, DEFAULT_THRESHOLDS)

    expect(t2.dagCompletionRate).toBeGreaterThan(0)
    expect(t2.dagCompletionRate).toBeLessThanOrEqual(1)
  })

  it("is deterministic: same input produces same output", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)
    const t2a = runTier2(report, t1, DEFAULT_THRESHOLDS)
    const t2b = runTier2(report, t1, DEFAULT_THRESHOLDS)

    expect(t2a).toEqual(t2b)
  })
})

describe("quality — Lucky Pass detection", () => {
  it("detects lucky pass when no verification and high risk score", () => {
    const t2HighRisk = {
      toolDiversity: 3,
      explorationBeforeEditRatio: 0.1,
      verificationAttemptCount: 0,
      errorRecoveryPatterns: 0,
      dagCompletionRate: 1,
      dagFanOut: 2,
      dagDepth: 3,
      stepEfficiency: 0.5,
      luckyPassRiskScore: 6,
    }

    const result = detectLuckyPass(t2HighRisk)
    expect(result.isLucky).toBe(true)
    expect(result.score).toBeGreaterThanOrEqual(4)
  })

  it("does NOT flag trajectories with verification", () => {
    const t2Clean = {
      toolDiversity: 5,
      explorationBeforeEditRatio: 0.8,
      verificationAttemptCount: 3,
      errorRecoveryPatterns: 2,
      dagCompletionRate: 1,
      dagFanOut: 3,
      dagDepth: 4,
      stepEfficiency: 0.9,
      luckyPassRiskScore: 1,
    }

    const result = detectLuckyPass(t2Clean)
    expect(result.isLucky).toBe(false)
  })

  it("returns reasons for lucky pass score", () => {
    const t2NoVerify = {
      toolDiversity: 2,
      explorationBeforeEditRatio: 0.05,
      verificationAttemptCount: 0,
      errorRecoveryPatterns: 0,
      dagCompletionRate: 1,
      dagFanOut: 1,
      dagDepth: 1,
      stepEfficiency: 0.3,
      luckyPassRiskScore: 4,
    }

    const result = detectLuckyPass(t2NoVerify)
    expect(result.reasons.length).toBeGreaterThan(0)
    if (result.isLucky) {
      expect(result.reasons.some((r) => r.toLowerCase().includes("lucky"))).toBe(true)
    }
  })
})

describe("quality — Quality Tier assignment", () => {
  it("is deterministic: same input produces same tier", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)
    const t2 = runTier2(report, t1, DEFAULT_THRESHOLDS)
    const q1 = runQualityPipeline(t1, t2)
    const q2 = runQualityPipeline(t1, t2)

    expect(q1.tier).toBe(q2.tier)
  })

  it("assigns broken for structurally invalid data", () => {
    const t1Broken = {
      messageCount: 0,
      completedToolCalls: 0,
      errorToolCalls: 0,
      toolCallValidityRate: 0,
      assistantFinishStatus: null,
      hasPrunedToolOutputs: false,
      repeatedIdenticalToolCalls: 0,
      finalAssistantError: false,
      structurallyValid: false,
    }
    const t2Default = {
      toolDiversity: 0,
      explorationBeforeEditRatio: 0,
      verificationAttemptCount: 0,
      errorRecoveryPatterns: 0,
      dagCompletionRate: 0,
      dagFanOut: 0,
      dagDepth: 0,
      stepEfficiency: 0,
      luckyPassRiskScore: 0,
    }

    const q = runQualityPipeline(t1Broken, t2Default)
    expect(q.tier).toBe("broken")
  })

  it("assigns noisy for sparse data", () => {
    const t1Noisy = {
      messageCount: 2,
      completedToolCalls: 0,
      errorToolCalls: 1,
      toolCallValidityRate: 0,
      assistantFinishStatus: "stop",
      hasPrunedToolOutputs: false,
      repeatedIdenticalToolCalls: 0,
      finalAssistantError: false,
      structurallyValid: true,
    }
    const t2Default = {
      toolDiversity: 1,
      explorationBeforeEditRatio: 0,
      verificationAttemptCount: 0,
      errorRecoveryPatterns: 0,
      dagCompletionRate: 0,
      dagFanOut: 0,
      dagDepth: 0,
      stepEfficiency: 0,
      luckyPassRiskScore: 0,
    }

    const q = runQualityPipeline(t1Noisy, t2Default)
    expect(q.tier).toBe("noisy")
  })

  it("produces quality report with tier1 and tier2 fields for fixture", () => {
    const raw = fs.readFileSync(FIXTURE_PATH, "utf-8")
    const report = SessionExportReportSchema.parse(JSON.parse(raw))
    const t1 = runTier1(report)
    const t2 = runTier2(report, t1, DEFAULT_THRESHOLDS)
    const q = runQualityPipeline(t1, t2)

    expect(q.tier1).toEqual(t1)
    expect(q.tier2).toEqual(t2)
    expect(typeof q.tier).toBe("string")
  })

  it("includes optional critique report when critique is provided", () => {
    const t1 = {
      messageCount: 5,
      completedToolCalls: 4,
      errorToolCalls: 0,
      toolCallValidityRate: 1,
      assistantFinishStatus: "stop",
      hasPrunedToolOutputs: false,
      repeatedIdenticalToolCalls: 1,
      finalAssistantError: false,
      structurallyValid: true,
    }
    const t2 = {
      toolDiversity: 3,
      explorationBeforeEditRatio: 0.5,
      verificationAttemptCount: 1,
      errorRecoveryPatterns: 1,
      dagCompletionRate: 1,
      dagFanOut: 2,
      dagDepth: 3,
      stepEfficiency: 0.8,
      luckyPassRiskScore: 1,
    }
    const q = runQualityPipeline(t1, t2, {
      critiqueEnabled: true,
      critiqueScores: { overall: 8 },
      critiqueSummary: "Good trajectory.",
    })

    expect(q.critique).toBeDefined()
    expect(q.critique!.enabled).toBe(true)
    expect(q.critique!.scores).toBeDefined()
    expect(q.critique!.summary).toBe("Good trajectory.")
  })
})
