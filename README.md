# Session Exporter Plugin

Export Synergy sessions as high-quality agentic coding training data.

## Overview

This plugin captures complete session trajectories — including multi-turn tool use, DAG planning, subagent delegation, tool outputs, file diffs, session metadata, and system prompt context — and exports them as structured, quality-annotated datasets suitable for:

- Supervised fine-tuning (SFT)
- Tool-use behavior cloning
- Offline quality analysis
- Future preference-data construction

## ⚠️ Privacy & Security Warnings

**System prompts may contain sensitive information.** By default, the plugin captures system prompts at runtime (when the `experimental.chat.system.transform` hook is available). These prompts may include:

- Proprietary agent instructions
- Project-specific context and memory
- Environment metadata
- User preferences

Review exported system prompt files before sharing or using for training.

**PII redaction** is enabled by default using regex patterns. It covers: emails, API keys, IP addresses, local user paths, SSH keys, database URLs, and cloud credentials. The PII audit log stores _only_ redaction metadata (type, count, location) — never original sensitive values.

**Channel sessions** (Feishu/Lark, etc.) are excluded from auto-export by default. Enable explicitly in config if needed.

## Installation

```bash
# Clone the plugin source to your synergy plugins directory
git clone <repo-url> ~/.synergy/data/plugin/session-exporter/
# Or install from the marketplace
synergy plugin install session-exporter
```

Enable the plugin with the Synergy plugin command:

```bash
synergy plugin add file:///absolute/path/to/session-exporter
```

Or add it to the Synergy config `plugin` array:

```jsonc
{
  "plugin": ["file:///absolute/path/to/session-exporter"],
}
```

Restart Synergy, or reload plugin/runtime state from an active Synergy session.

## Quick Start

### CLI

```bash
# Export a session
synergy session-exporter export --sessionID ses_abc123

# Force re-export
synergy session-exporter export --sessionID ses_abc123 --force

# List exported sessions
synergy session-exporter list --limit 10

# View config
synergy session-exporter config get

# Set config key
synergy session-exporter config set --key output.directory --value '"/tmp/my-exports"'
```

### Agent Tools

Use `export_session`, `list_exports`, or `export_config` in any Synergy session.

```
/export_session sessionID="ses_abc123"
/list_exports limit=5 qualityTier="solid"
/export_config action="view"
```

## Output Structure

```
~/.synergy/data/plugin/session-exporter/exports/
├── index.json                              # Global export index
└── {sessionID}/
    ├── manifest.json                       # Export metadata
    ├── quality_report.json                 # Tier 1 + Tier 2 quality signals
    ├── pii_audit.json                      # PII redaction audit log
    ├── contamination_check.json            # Benchmark contamination results
    ├── session_export.raw.json             # Raw full export (gzip-decompressed)
    ├── system_prompt_captured.md           # Captured system prompt (if available)
    ├── tool_output_capture.jsonl           # Pre-compaction tool outputs
    ├── session_info.json                   # Session metadata summary
    ├── dag.json                            # DAG node data
    ├── diffs.json                          # File diffs from session
    └── trajectory/
        ├── trajectory.adp.json             # ADP-compatible trajectory
        ├── sft.sharegpt.json               # ShareGPT format (Axolotl-compatible)
        └── raw_messages.jsonl              # One message per line (high-fidelity)
```

### Format Notes

- **ADP format** (`trajectory.adp.json`): Custom ADP-inspired schema with action/observation entries. Validates against an embedded JSON Schema.
- **ShareGPT format** (`sft.sharegpt.json`): OpenAI function-call style targeting Axolotl's ShareGPT loader. Supports `human`/`gpt`/`tool` message roles.
- **Raw JSONL** (`raw_messages.jsonl`): One line per persisted message with all parts. This is the debugging baseline for all derived formats.
- **DPO is not emitted** in v0.1. Preference data requires explicit chosen/rejected signals.

## Configuration

Default configuration:

```jsonc
{
  "autoExport": {
    "enabled": true,
    "debounceMs": 30000,
    "filters": {
      "agents": [],
      "categories": ["project"],
      "includeChannelSessions": false,
      "minMessages": 3,
      "excludeTitlePatterns": ["^test", "^demo", "^scratch"],
      "minDurationMs": 0,
    },
  },
  "output": {
    "directory": "~/.synergy/data/plugin/session-exporter/exports/",
    "formats": ["adp", "sharegpt", "raw"],
    "includeCapturedSystemPrompt": true,
    "includeDAG": true,
    "includeDiffs": true,
    "maxExportSizeMB": 50,
    "atomicWrites": true,
  },
  "quality": {
    "enabled": true,
    "critique": { "enabled": false, "modelID": null, "maxTokens": 4096 },
    "minQualityTier": "noisy",
    "rejectLuckyPass": true,
    "rejectKnownContamination": true,
    "thresholds": {
      "minToolValidityRate": 0.7,
      "maxRepeatedIdenticalToolCalls": 3,
      "missingVerificationLuckyPassWeight": 2,
    },
  },
  "privacy": {
    "piiRedaction": {
      "enabled": true,
      "mode": "regex-only",
      "redactPaths": true,
      "redactEmails": true,
      "redactAPIKeys": true,
      "redactIPs": true,
      "allowlist": [],
    },
    "contaminationCheck": {
      "enabled": true,
      "blocklist": [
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
```

### Config Keys

| Key                                  | Type     | Default          | Description                             |
| ------------------------------------ | -------- | ---------------- | --------------------------------------- |
| `autoExport.enabled`                 | boolean  | true             | Enable automatic export on session idle |
| `autoExport.debounceMs`              | number   | 30000            | Debounce window for auto-export (ms)    |
| `autoExport.filters.categories`      | string[] | ["project"]      | Session categories to auto-export       |
| `autoExport.filters.minMessages`     | number   | 3                | Minimum messages before auto-export     |
| `output.directory`                   | string   | `~/.synergy/...` | Export output directory                 |
| `output.formats`                     | string[] | all              | Formats to generate                     |
| `quality.critique.enabled`           | boolean  | false            | Enable LLM critique (Tier 3)            |
| `quality.minQualityTier`             | string   | "noisy"          | Minimum quality tier to accept          |
| `quality.rejectLuckyPass`            | boolean  | true             | Reject lucky-pass trajectories          |
| `privacy.piiRedaction.mode`          | string   | "regex-only"     | PII detection mode                      |
| `privacy.contaminationCheck.enabled` | boolean  | true             | Enable benchmark contamination check    |

## Quality Tiers

| Tier     | Description          | Criteria                                                               |
| -------- | -------------------- | ---------------------------------------------------------------------- |
| `ideal`  | Excellent trajectory | ≥90% tool validity, multiple tools, verification steps, error recovery |
| `solid`  | Good trajectory      | ≥70% validity, some exploration, moderate tool diversity               |
| `lucky`  | Suspicious success   | Missing verification, high lucky-pass score                            |
| `noisy`  | Poor quality         | Many errors, few messages, structural issues                           |
| `broken` | Invalid              | Failed structural validation, empty export                             |

## Development

```bash
cd plugins/session-exporter
bun install
bun run typecheck
bun test
```

### Running Tests

```bash
bun test
# or with watch mode
bun test --watch
```

## License

MIT
