import { gunzipSync } from "zlib"
import { SessionExportReportSchema, type SessionExportReport } from "../lib/types"

/**
 * Decompress gzipped response bytes from the session export endpoint.
 * Validates the result against SessionExportReportSchema.
 */
export async function decompressExportResponse(response: Response): Promise<SessionExportReport> {
  const arrayBuffer = await response.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  // Decompress gzip using Node.js zlib
  const decompressed = gunzipSync(buffer)
  const text = decompressed.toString("utf-8")

  const parsed = JSON.parse(text)
  const validated = SessionExportReportSchema.parse(parsed)
  return validated
}

/**
 * Decompress a gzipped buffer (alternative for raw byte input).
 */
export function decompressBytes(bytes: Uint8Array): SessionExportReport {
  const buffer = Buffer.from(bytes)
  const decompressed = gunzipSync(buffer)
  const text = decompressed.toString("utf-8")
  const parsed = JSON.parse(text)
  return SessionExportReportSchema.parse(parsed)
}
