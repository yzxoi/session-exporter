import { describe, it, expect } from "bun:test"
import { redactPII, containsPII } from "../src/privacy/pii-redaction"

describe("pii-redaction", () => {
  describe("email redaction", () => {
    it("redacts email addresses", () => {
      const text = "Contact me at test@example.com for support."
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("test@example.com")
      expect(redacted).toContain("[REDACTED_EMAIL]")
      expect(entries.length).toBeGreaterThan(0)
      expect(entries[0].type).toBe("email")
    })

    it("redacts emails with plus signs", () => {
      const text = "Email: test+tag@example.com"
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("test+tag@example.com")
      expect(entries.length).toBeGreaterThan(0)
    })

    it("redacts multiple emails in one text", () => {
      const text = "a@b.com and c@d.com"
      const { redacted, entries } = redactPII(text, "test")
      expect(entries.length).toBe(2)
    })
  })

  describe("API key redaction", () => {
    it("redacts OpenAI-style API keys (sk- prefix)", () => {
      const text = 'api_key = "sk-abc123def456ghi789jkl012mno345pqr678stu901vwx234yz0"'
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("sk-abc123")
      expect(entries.some((e) => e.type === "api_key")).toBe(true)
    })

    it("redacts pk- prefixed keys", () => {
      const text = "pk-abc123def456ghi789jkl012"
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("pk-abc123")
      expect(entries.some((e) => e.type === "api_key")).toBe(true)
    })
  })

  describe("IP address redaction", () => {
    it("redacts IPv4 addresses", () => {
      const text = "Server at 192.168.1.1 responded."
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("192.168.1.1")
      expect(redacted).toContain("[REDACTED_IP]")
      expect(entries.some((e) => e.type === "ip_address")).toBe(true)
    })
  })

  describe("username path redaction", () => {
    it("redacts macOS user paths", () => {
      const text = "Workspace at /Users/johndoe/project"
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("/Users/johndoe")
      expect(redacted).toContain("[REDACTED_USER_PATH]")
      expect(entries.some((e) => e.type === "username_path")).toBe(true)
    })

    it("redacts Windows user paths", () => {
      const text = "Workspace at C:\\Users\\johndoe\\project"
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("C:\\Users\\johndoe")
      expect(entries.some((e) => e.type === "username_path")).toBe(true)
    })
  })

  describe("Bear token redaction", () => {
    it("redacts Bearer tokens", () => {
      const text = "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0"
      const { redacted, entries } = redactPII(text, "test")
      expect(redacted).not.toContain("eyJhbGciOiJIUzI1NiJ9")
      expect(entries.some((e) => e.type === "bearer_token")).toBe(true)
    })
  })

  describe("audit log integrity", () => {
    it("does NOT store original sensitive values in the audit log", () => {
      const text = "Email: secret@example.com, IP: 10.0.0.1"
      const { entries } = redactPII(text, "test")

      for (const entry of entries) {
        expect(entry.originalLength).toBeGreaterThan(0)
        expect(typeof entry.type).toBe("string")
        expect(entry.replacement).not.toContain("secret@example.com")
        expect(entry.replacement).not.toContain("10.0.0.1")
      }
    })

    it("records field path and original length for each redaction", () => {
      const text = "test@example.com"
      const { entries } = redactPII(text, "user.email", "msg_001", "part_001")
      expect(entries.length).toBe(1)
      expect(entries[0].fieldPath).toBe("user.email")
      expect(entries[0].messageID).toBe("msg_001")
      expect(entries[0].partID).toBe("part_001")
      expect(entries[0].originalLength).toBeGreaterThan(0)
    })
  })

  describe("allowlist support", () => {
    it("skips redaction for allowlisted types", () => {
      const text = "Contact: test@example.com"
      const { redacted, entries } = redactPII(text, "test", undefined, undefined, ["email"])
      expect(redacted).toContain("test@example.com")
      expect(entries.length).toBe(0)
    })
  })

  describe("containsPII", () => {
    it("returns true when email is present", () => {
      expect(containsPII("Contact: a@b.com")).toBe(true)
    })

    it("returns true when IP is present", () => {
      expect(containsPII("IP: 192.168.0.1")).toBe(true)
    })

    it("returns false for clean text", () => {
      expect(containsPII("Hello world, this is a clean message.")).toBe(false)
    })
  })
})
