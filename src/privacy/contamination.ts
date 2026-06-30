import type { ContaminationReport, ContaminationMatch, ContaminationStatus } from "../lib/types"

/**
 * Default blocklist of benchmark names and common instance IDs.
 */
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

/**
 * Common instance ID patterns for contamination detection.
 */
const INSTANCE_ID_PATTERNS = [
  /\bswe-bench\b/i,
  /\bswebench\b/i,
  /\bhummneval\b/i,
  /\bhuman-eval\b/i,
  /\bmbpp\b/i,
  /\bcodecontests\b/i,
  /\bapps\b/i,
  /\blivecodebench\b/i,
  /\bbigcodebench\b/i,
  /\bbfcl\b/i,
  /\btau-bench\b/i,
  /\bτ-bench\b/i,
  /\bgaia\b/i,
]

/**
 * Check a session export for contamination against benchmark blocklist.
 */
export function checkContamination(
  text: string,
  blocklist: string[] = DEFAULT_BLOCKLIST,
  rejectKnownContamination: boolean,
): ContaminationReport {
  const matches: ContaminationMatch[] = []

  // Check for exact benchmark name matches
  for (const benchmark of blocklist) {
    const escaped = benchmark.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const exactRegex = new RegExp(`\\b${escaped}\\b`, "gi")
    let match: RegExpExecArray | null
    while ((match = exactRegex.exec(text)) !== null) {
      matches.push({
        benchmark,
        matchType: "exact",
        context: extractContext(text, match.index),
      })
    }
  }

  // Check for fuzzy instance ID patterns
  for (const pattern of INSTANCE_ID_PATTERNS) {
    let m: RegExpExecArray | null
    const p = new RegExp(pattern.source, "gi")
    while ((m = p.exec(text)) !== null) {
      // Avoid double-counting if already caught by exact match
      const benchmarkName = m[0]
      if (!matches.some((existing) => existing.benchmark.toLowerCase() === benchmarkName.toLowerCase())) {
        matches.push({
          benchmark: benchmarkName,
          matchType: "fuzzy",
          context: extractContext(text, m.index),
        })
      }
    }
  }

  // Deduplicate matches
  const unique = new Map<string, ContaminationMatch>()
  for (const match of matches) {
    const key = `${match.benchmark}:${match.context.slice(0, 40)}`
    unique.set(key, match)
  }

  const uniqueMatches = Array.from(unique.values())

  // Determine status
  let status: ContaminationStatus = "clean"
  const exactMatches = uniqueMatches.filter((m) => m.matchType === "exact")
  const fuzzyMatches = uniqueMatches.filter((m) => m.matchType === "fuzzy")

  if (exactMatches.length >= 2 || (exactMatches.length >= 1 && fuzzyMatches.length >= 2)) {
    status = "contaminated"
  } else if (exactMatches.length >= 1 || fuzzyMatches.length >= 2) {
    status = "suspicious"
  }

  const blocked = rejectKnownContamination && status === "contaminated"

  return { status, matches: uniqueMatches, blocked }
}

function extractContext(text: string, index: number, radius: number = 40): string {
  const start = Math.max(0, index - radius)
  const end = Math.min(text.length, index + radius)
  let context = text.slice(start, end)
  if (start > 0) context = "..." + context
  if (end < text.length) context = context + "..."
  return context.replace(/\n/g, " ")
}
