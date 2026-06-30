import type { PIIAuditReport, PIIRedactionEntry } from "../lib/types"

/**
 * Regex patterns for PII detection.
 */
const PII_PATTERNS: { type: string; pattern: RegExp; replacement: string }[] = [
  // Email addresses
  { type: "email", pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, replacement: "[REDACTED_EMAIL]" },
  // API keys (common patterns)
  {
    type: "api_key",
    pattern: /(?:sk-|pk-|api[_-]?key[=_":]\s*|token[=_":]\s*|secret[=_":]\s*)[a-zA-Z0-9_-]{16,}/gi,
    replacement: "[REDACTED_API_KEY]",
  },
  // Bearer tokens
  { type: "bearer_token", pattern: /Bearer\s+[a-zA-Z0-9._-]+/g, replacement: "Bearer [REDACTED_TOKEN]" },
  // IP addresses (IPv4)
  { type: "ip_address", pattern: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, replacement: "[REDACTED_IP]" },
  // Local paths with usernames (e.g., /Users/username/ or /home/username/)
  {
    type: "username_path",
    pattern: /(?:\/Users\/|\/home\/|C:\\Users\\)[^/\\\s]+/g,
    replacement: "[REDACTED_USER_PATH]",
  },
  // Database URLs
  {
    type: "database_url",
    pattern: /(?:postgres(?:ql)?|mysql|mongodb|redis|rediss):\/\/[^\s"']+/g,
    replacement: "[REDACTED_DB_URL]",
  },
  // SSH keys in output
  {
    type: "ssh_key",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[^-]+-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    replacement: "[REDACTED_SSH_KEY]",
  },
  // Cloud credentials
  { type: "aws_key", pattern: /(?:AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16})/g, replacement: "[REDACTED_AWS_KEY]" },
]

/**
 * Redact PII from text content using regex patterns.
 * Returns the redacted text and an audit entry for each redaction.
 */
export function redactPII(
  text: string,
  fieldPath: string,
  messageID?: string,
  partID?: string,
  allowlist: string[] = [],
): { redacted: string; entries: PIIRedactionEntry[] } {
  let redacted = text
  const entries: PIIRedactionEntry[] = []

  for (const { type, pattern, replacement } of PII_PATTERNS) {
    // Check allowlist
    if (allowlist.includes(type)) continue

    let match: RegExpExecArray | null
    const regex = new RegExp(pattern.source, pattern.flags)

    while ((match = regex.exec(redacted)) !== null) {
      const originalValue = match[0]
      const originalLength = originalValue.length

      // Skip if the matched value appears in the allowlist
      if (allowlist.some((a) => originalValue.includes(a))) continue

      entries.push({
        type,
        fieldPath,
        messageID,
        partID,
        originalLength,
        replacement,
      })

      // Replace this occurrence
      redacted = redacted.slice(0, match.index) + replacement + redacted.slice(match.index + originalLength)

      // Reset regex lastIndex since we modified the string
      regex.lastIndex = match.index + replacement.length
    }
  }

  return { redacted, entries }
}

/**
 * Check if text contains PII patterns (without redacting).
 */
export function containsPII(text: string): boolean {
  for (const { pattern } of PII_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    if (regex.test(text)) return true
  }
  return false
}
