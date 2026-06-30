import { describe, it, expect } from "bun:test"
import { checkContamination } from "../src/privacy/contamination"

describe("contamination-check", () => {
  const DEFAULT_BLOCKLIST = [
    "SWE-bench",
    "SWE-bench Lite",
    "SWE-bench Verified",
    "HumanEval",
    "HumanEval+",
    "MBPP",
    "MBPP+",
    "CodeContests",
    "APPS",
    "LiveCodeBench",
    "BigCodeBench",
    "BFCL",
    "Berkeley Function Calling Leaderboard",
    "τ-bench",
    "tau-bench",
    "GAIA",
  ]

  it("returns clean for text without benchmark references", () => {
    const result = checkContamination(
      "This is a normal conversation about fixing a login bug.",
      DEFAULT_BLOCKLIST,
      true,
    )
    expect(result.status).toBe("clean")
    expect(result.matches.length).toBe(0)
    expect(result.blocked).toBe(false)
  })

  it("flags exact SWE-bench references", () => {
    const text = "This solution was tested on SWE-bench and achieved 45%."
    const result = checkContamination(text, DEFAULT_BLOCKLIST, true)
    expect(result.status).toBe("suspicious")
    expect(result.matches.length).toBeGreaterThan(0)
    expect(result.matches[0].benchmark).toBe("SWE-bench")
    expect(result.matches[0].matchType).toBe("exact")
  })

  it("flags exact HumanEval references", () => {
    const text = "The model scored 85% on HumanEval."
    const result = checkContamination(text, DEFAULT_BLOCKLIST, true)
    expect(result.status).toBe("suspicious")
    expect(result.matches[0].benchmark).toMatch(/HumanEval/i)
  })

  it("detects contaminated status from multiple exact matches", () => {
    const text = "Results on SWE-bench: 40%, HumanEval: 85%, MBPP: 90%."
    const result = checkContamination(text, DEFAULT_BLOCKLIST, true)
    expect(result.status).toBe("contaminated")
    expect(result.matches.length).toBeGreaterThanOrEqual(3)
  })

  it("blocks contaminated exports when rejectKnownContamination is true", () => {
    const text = "SWE-bench: 40%, HumanEval: 85%, MBPP: 90%."
    const result = checkContamination(text, DEFAULT_BLOCKLIST, true)
    expect(result.blocked).toBe(true)
  })

  it("does NOT block when rejectKnownContamination is false", () => {
    const text = "SWE-bench: 40%, HumanEval: 85%."
    const result = checkContamination(text, DEFAULT_BLOCKLIST, false)
    expect(result.blocked).toBe(false)
    expect(result.status).toBe("contaminated")
  })

  it("provides context for each match", () => {
    const text = "Testing on SWE-bench was done with the patch."
    const result = checkContamination(text, DEFAULT_BLOCKLIST, true)
    expect(result.matches.length).toBeGreaterThan(0)
    expect(result.matches[0].context).toBeTruthy()
    expect(result.matches[0].context.length).toBeGreaterThan(0)
  })

  it("detects GAIA benchmark references", () => {
    const text = "Agent evaluated on GAIA validation set."
    const result = checkContamination(text, DEFAULT_BLOCKLIST, true)
    expect(result.status).not.toBe("clean")
  })

  it("deduplicates matches", () => {
    const text = "SWE-bench SWE-bench SWE-bench"
    const result = checkContamination(text, DEFAULT_BLOCKLIST, true)
    // Should have one unique match, not three
    const sweBenchMatches = result.matches.filter((m) => m.benchmark === "SWE-bench")
    expect(sweBenchMatches.length).toBe(1)
  })
})
