import z from "zod"

// ---------------------------------------------------------------------------
// Session Export Report (matching server SessionExport.Report)
// ---------------------------------------------------------------------------

export const SessionExportMode = z.enum(["compact", "standard", "full"])
export type SessionExportMode = z.infer<typeof SessionExportMode>

const TimeSchema = z
  .object({
    created: z.number().optional(),
    updated: z.number().optional(),
    start: z.number().optional(),
    end: z.number().optional(),
    started: z.number().optional(),
    completed: z.number().optional(),
    running: z.number().optional(),
    compacted: z.union([z.number(), z.boolean()]).optional(),
  })
  .passthrough()

export const MessageInfoSchema = z
  .object({
    id: z.string(),
    sessionID: z.string().optional(),
    role: z.string(),
    time: TimeSchema.optional(),
    created: z.number().optional(),
    parent: z.string().nullable().optional(),
    parentID: z.string().optional(),
    title: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    agent: z.string().optional(),
    modelID: z.string().optional(),
    providerID: z.string().optional(),
    finish: z.string().optional(),
    error: z.unknown().optional(),
    system: z.string().optional(),
  })
  .passthrough()
export type MessageInfo = z.infer<typeof MessageInfoSchema>

export const PartStateSchema = z
  .object({
    status: z.string(),
    input: z.record(z.string(), z.unknown()).optional(),
    raw: z.string().optional(),
    output: z.string().optional(),
    title: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    time: TimeSchema.optional(),
    error: z.string().optional(),
  })
  .passthrough()
export type PartState = z.infer<typeof PartStateSchema>

export const PartSchema = z
  .object({
    id: z.string().optional(),
    sessionID: z.string().optional(),
    messageID: z.string().optional(),
    type: z.string(),
    text: z.string().optional(),
    state: PartStateSchema.optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    callID: z.string().optional(),
    tool: z.string().optional(),
    args: z.record(z.string(), z.unknown()).optional(),
    name: z.string().optional(),
  })
  .passthrough()
export type Part = z.infer<typeof PartSchema>

export const MessageWithPartsSchema = z.object({
  info: MessageInfoSchema,
  parts: z.array(PartSchema),
})
export type MessageWithParts = z.infer<typeof MessageWithPartsSchema>

export const DagNodeSchema = z.object({
  id: z.string(),
  content: z.string().optional(),
  status: z.string(),
  deps: z.array(z.string()),
  assign: z.string().optional(),
  memo: z.string().optional(),
})
export type DagNode = z.infer<typeof DagNodeSchema>

export const TodoInfoSchema = z.object({
  id: z.string(),
  title: z.string().optional(),
  status: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})
export type TodoInfo = z.infer<typeof TodoInfoSchema>

export const FileDiffSchema = z
  .object({
    file: z.string().optional(),
    path: z.string().optional(),
    before: z.string().optional(),
    after: z.string().optional(),
    additions: z.number().optional(),
    deletions: z.number().optional(),
    type: z.string().optional(),
    diff: z.string().optional(),
    hunks: z.array(z.unknown()).optional(),
  })
  .passthrough()
export type FileDiff = z.infer<typeof FileDiffSchema>

export const SessionInfoSchema = z
  .object({
    id: z.string(),
    title: z.string().optional(),
    agent: z.string().optional(),
    category: z.string().optional(),
    created: z.number().optional(),
    updated: z.number().optional(),
    parent: z.string().nullable().optional(),
    parentID: z.string().optional(),
    scope: z.unknown().optional(),
    version: z.string().optional(),
    time: TimeSchema.optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough()
export type SessionInfo = z.infer<typeof SessionInfoSchema>

export const SessionDataSchema = z.object({
  info: SessionInfoSchema,
  messages: z.array(MessageWithPartsSchema),
  dag: z.array(DagNodeSchema),
  todos: z.array(TodoInfoSchema),
  diffs: z.array(FileDiffSchema),
})
export type SessionData = z.infer<typeof SessionDataSchema>

export const SessionExportReportSchema = z.object({
  version: z.literal(1),
  generatedAt: z.number(),
  synergyVersion: z.string(),
  mode: SessionExportMode,
  rootSessionID: z.string(),
  sessions: z.array(SessionDataSchema),
})
export type SessionExportReport = z.infer<typeof SessionExportReportSchema>

// ---------------------------------------------------------------------------
// Tool output capture (hook capture)
// ---------------------------------------------------------------------------

export const ToolOutputCaptureSchema = z.object({
  tool: z.string(),
  sessionID: z.string(),
  callID: z.string(),
  title: z.string().optional(),
  output: z.string(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  capturedAt: z.number(),
})
export type ToolOutputCapture = z.infer<typeof ToolOutputCaptureSchema>

// ---------------------------------------------------------------------------
// System prompt capture
// ---------------------------------------------------------------------------

export const SystemPromptStatus = z.enum(["captured", "partial", "unavailable"])
export type SystemPromptStatus = z.infer<typeof SystemPromptStatus>

export const SystemPromptCaptureSchema = z.object({
  sessionID: z.string(),
  timestamp: z.number(),
  system: z.array(z.string()),
})
export type SystemPromptCapture = z.infer<typeof SystemPromptCaptureSchema>

// ---------------------------------------------------------------------------
// Turn metadata capture
// ---------------------------------------------------------------------------

export const TurnMetadataCaptureSchema = z.object({
  sessionID: z.string(),
  userMessageID: z.string(),
  assistantMessageID: z.string(),
  finish: z.string().optional(),
  error: z.string().optional(),
  capturedAt: z.number(),
})
export type TurnMetadataCapture = z.infer<typeof TurnMetadataCaptureSchema>

// ---------------------------------------------------------------------------
// Quality report types
// ---------------------------------------------------------------------------

export const QualityTier = z.enum(["broken", "noisy", "lucky", "solid", "ideal"])
export type QualityTier = z.infer<typeof QualityTier>

export const Tier1ReportSchema = z.object({
  messageCount: z.number(),
  completedToolCalls: z.number(),
  errorToolCalls: z.number(),
  toolCallValidityRate: z.number(),
  assistantFinishStatus: z.string().nullable(),
  hasPrunedToolOutputs: z.boolean(),
  repeatedIdenticalToolCalls: z.number(),
  finalAssistantError: z.boolean(),
  structurallyValid: z.boolean(),
})
export type Tier1Report = z.infer<typeof Tier1ReportSchema>

export const Tier2ReportSchema = z.object({
  toolDiversity: z.number(),
  explorationBeforeEditRatio: z.number(),
  verificationAttemptCount: z.number(),
  errorRecoveryPatterns: z.number(),
  dagCompletionRate: z.number(),
  dagFanOut: z.number(),
  dagDepth: z.number(),
  stepEfficiency: z.number(),
  luckyPassRiskScore: z.number(),
})
export type Tier2Report = z.infer<typeof Tier2ReportSchema>

export const QualityReportSchema = z.object({
  tier: QualityTier,
  tier1: Tier1ReportSchema,
  tier2: Tier2ReportSchema,
  critique: z
    .object({
      enabled: z.boolean(),
      scores: z.record(z.string(), z.number()).optional(),
      summary: z.string().optional(),
    })
    .optional(),
})
export type QualityReport = z.infer<typeof QualityReportSchema>

// ---------------------------------------------------------------------------
// PII audit types
// ---------------------------------------------------------------------------

export const PIIRedactionEntrySchema = z.object({
  type: z.string(),
  fieldPath: z.string(),
  messageID: z.string().optional(),
  partID: z.string().optional(),
  originalLength: z.number(),
  replacement: z.string(),
})
export type PIIRedactionEntry = z.infer<typeof PIIRedactionEntrySchema>

export const PIIAuditReportSchema = z.object({
  redactionsApplied: z.number(),
  entries: z.array(PIIRedactionEntrySchema),
  mode: z.string(),
})
export type PIIAuditReport = z.infer<typeof PIIAuditReportSchema>

// ---------------------------------------------------------------------------
// Contamination check types
// ---------------------------------------------------------------------------

export const ContaminationStatus = z.enum(["clean", "suspicious", "contaminated"])
export type ContaminationStatus = z.infer<typeof ContaminationStatus>

export const ContaminationMatchSchema = z.object({
  benchmark: z.string(),
  matchType: z.enum(["exact", "fuzzy"]),
  context: z.string(),
})
export type ContaminationMatch = z.infer<typeof ContaminationMatchSchema>

export const ContaminationReportSchema = z.object({
  status: ContaminationStatus,
  matches: z.array(ContaminationMatchSchema),
  blocked: z.boolean(),
})
export type ContaminationReport = z.infer<typeof ContaminationReportSchema>

// ---------------------------------------------------------------------------
// ADP trajectory types
// ---------------------------------------------------------------------------

export const ActionRole = z.enum(["user", "assistant", "tool", "system"])
export type ActionRole = z.infer<typeof ActionRole>

export const ActionType = z.enum([
  "text",
  "tool_call",
  "tool_result",
  "reasoning",
  "planning",
  "delegation",
  "observation",
  "error",
])
export type ActionType = z.infer<typeof ActionType>

export const ActionKind = z.enum(["explore", "read", "write", "edit", "search", "plan", "delegate", "verify", "other"])
export type ActionKind = z.infer<typeof ActionKind>

export const ADPEntrySchema = z.object({
  role: ActionRole,
  type: ActionType,
  kind: ActionKind.optional(),
  content: z.string(),
  tool: z.string().optional(),
  toolArgs: z.record(z.string(), z.unknown()).optional(),
  toolResult: z.string().optional(),
  toolError: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  timestamp: z.number().optional(),
})
export type ADPEntry = z.infer<typeof ADPEntrySchema>

export const ADPReportSchema = z.object({
  schema: z.literal("adp-v1"),
  sessionID: z.string(),
  generatedAt: z.number(),
  trajectory: z.array(ADPEntrySchema),
  metadata: z.object({
    sessionTitle: z.string().optional(),
    agent: z.string().optional(),
    category: z.string().optional(),
    messageCount: z.number(),
    toolCallCount: z.number(),
    qualityTier: QualityTier.optional(),
  }),
})
export type ADPReport = z.infer<typeof ADPReportSchema>

// ---------------------------------------------------------------------------
// ShareGPT format types
// ---------------------------------------------------------------------------

export const ShareGPTMessageSchema = z.object({
  from: z.string(),
  value: z.string(),
})
export type ShareGPTMessage = z.infer<typeof ShareGPTMessageSchema>

export const ShareGPTConversationSchema = z.object({
  id: z.string().optional(),
  conversations: z.array(ShareGPTMessageSchema),
  system: z.string().optional(),
})
export type ShareGPTConversation = z.infer<typeof ShareGPTConversationSchema>

// ---------------------------------------------------------------------------
// Export index types
// ---------------------------------------------------------------------------

export const ExportStatus = z.enum(["completed", "failed", "in_progress"])
export type ExportStatus = z.infer<typeof ExportStatus>

export const ExportIndexEntrySchema = z.object({
  sessionID: z.string(),
  exportID: z.string(),
  exportedAt: z.number(),
  sessionUpdatedAt: z.number(),
  title: z.string().optional(),
  agent: z.string().optional(),
  category: z.string().optional(),
  messageCount: z.number(),
  toolCallCount: z.number(),
  qualityTier: QualityTier.optional(),
  formats: z.array(z.string()),
  path: z.string(),
  status: ExportStatus,
})
export type ExportIndexEntry = z.infer<typeof ExportIndexEntrySchema>

export const ExportIndexSchema = z.object({
  version: z.literal(1),
  updatedAt: z.number(),
  exports: z.array(ExportIndexEntrySchema),
})
export type ExportIndex = z.infer<typeof ExportIndexSchema>

// ---------------------------------------------------------------------------
// Plugin config schema (matching blueprint section 14)
// ---------------------------------------------------------------------------

export const PluginConfigSchema = z.object({
  autoExport: z.object({
    enabled: z.boolean().default(true),
    debounceMs: z.number().default(30000),
    filters: z
      .object({
        agents: z.array(z.string()).default([]),
        categories: z.array(z.string()).default(["project"]),
        includeChannelSessions: z.boolean().default(false),
        minMessages: z.number().default(3),
        excludeTitlePatterns: z.array(z.string()).default(["^test", "^demo", "^scratch"]),
        minDurationMs: z.number().default(0),
      })
      .default({
        agents: [],
        categories: ["project"],
        includeChannelSessions: false,
        minMessages: 3,
        excludeTitlePatterns: ["^test", "^demo", "^scratch"],
        minDurationMs: 0,
      }),
  }),
  output: z.object({
    directory: z.string().default("~/.synergy/data/plugin/session-exporter/exports/"),
    formats: z.array(z.enum(["adp", "sharegpt", "raw"])).default(["adp", "sharegpt", "raw"]),
    includeCapturedSystemPrompt: z.boolean().default(true),
    includeDAG: z.boolean().default(true),
    includeDiffs: z.boolean().default(true),
    maxExportSizeMB: z.number().default(50),
    atomicWrites: z.boolean().default(true),
  }),
  quality: z.object({
    enabled: z.boolean().default(true),
    critique: z.object({
      enabled: z.boolean().default(false),
      modelID: z.string().nullable().default(null),
      maxTokens: z.number().default(4096),
    }),
    minQualityTier: QualityTier.default("noisy"),
    rejectLuckyPass: z.boolean().default(true),
    rejectKnownContamination: z.boolean().default(true),
    thresholds: z.object({
      minToolValidityRate: z.number().default(0.7),
      maxRepeatedIdenticalToolCalls: z.number().default(3),
      missingVerificationLuckyPassWeight: z.number().default(2),
    }),
  }),
  privacy: z.object({
    piiRedaction: z.object({
      enabled: z.boolean().default(true),
      mode: z.enum(["regex-only", "regex+ner"]).default("regex-only"),
      redactPaths: z.boolean().default(true),
      redactEmails: z.boolean().default(true),
      redactAPIKeys: z.boolean().default(true),
      redactIPs: z.boolean().default(true),
      allowlist: z.array(z.string()).default([]),
    }),
    contaminationCheck: z.object({
      enabled: z.boolean().default(true),
      blocklist: z
        .array(z.string())
        .default([
          "SWE-bench",
          "HumanEval",
          "MBPP",
          "CodeContests",
          "APPS",
          "LiveCodeBench",
          "BigCodeBench",
          "BFCL",
          "τ-bench",
          "GAIA",
        ]),
    }),
  }),
})
export type PluginConfig = z.infer<typeof PluginConfigSchema>

export const DEFAULT_CONFIG: PluginConfig = {
  autoExport: {
    enabled: true,
    debounceMs: 30000,
    filters: {
      agents: [],
      categories: ["project"],
      includeChannelSessions: false,
      minMessages: 3,
      excludeTitlePatterns: ["^test", "^demo", "^scratch"],
      minDurationMs: 0,
    },
  },
  output: {
    directory: "~/.synergy/data/plugin/session-exporter/exports/",
    formats: ["adp", "sharegpt", "raw"],
    includeCapturedSystemPrompt: true,
    includeDAG: true,
    includeDiffs: true,
    maxExportSizeMB: 50,
    atomicWrites: true,
  },
  quality: {
    enabled: true,
    critique: { enabled: false, modelID: null, maxTokens: 4096 },
    minQualityTier: "noisy",
    rejectLuckyPass: true,
    rejectKnownContamination: true,
    thresholds: {
      minToolValidityRate: 0.7,
      maxRepeatedIdenticalToolCalls: 3,
      missingVerificationLuckyPassWeight: 2,
    },
  },
  privacy: {
    piiRedaction: {
      enabled: true,
      mode: "regex-only",
      redactPaths: true,
      redactEmails: true,
      redactAPIKeys: true,
      redactIPs: true,
      allowlist: [],
    },
    contaminationCheck: {
      enabled: true,
      blocklist: [
        "SWE-bench",
        "HumanEval",
        "MBPP",
        "CodeContests",
        "APPS",
        "LiveCodeBench",
        "BigCodeBench",
        "BFCL",
        "τ-bench",
        "GAIA",
      ],
    },
  },
}
