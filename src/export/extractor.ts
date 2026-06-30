import type { SessionExportReport, SessionExportMode } from "../lib/types"
import { decompressBytes, decompressExportResponse } from "./decompress"

/**
 * Extract session data via the SDK client's export.download endpoint.
 */
export async function extractSession(
  client: { export: { download: Function } },
  sessionID: string,
  mode: SessionExportMode = "full",
): Promise<SessionExportReport> {
  const result = await client.export.download(
    {
      sessionID,
      mode,
    },
    { parseAs: "arrayBuffer" },
  )

  const response: Response | undefined = result.response
  if (response && !response.ok) {
    throw new Error(`Export download failed for session ${sessionID}: ${response.status}`)
  }

  const data = result.data
  if (data instanceof ArrayBuffer) return decompressBytes(new Uint8Array(data))
  if (data instanceof Uint8Array) return decompressBytes(data)
  if (typeof Blob !== "undefined" && data instanceof Blob)
    return decompressBytes(new Uint8Array(await data.arrayBuffer()))

  if (response) return decompressExportResponse(response.clone())
  throw new Error(`Export download failed for session ${sessionID}: no response data`)
}
