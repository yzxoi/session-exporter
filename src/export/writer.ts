import fs from "fs/promises"
import path from "path"
import { ExportIndexSchema, type ExportIndex, type ExportIndexEntry, type QualityTier } from "../lib/types"

/**
 * Atomic file writer — writes to temp then renames to prevent partial exports.
 */
export class AtomicWriter {
  private exportDir: string

  constructor(exportDir: string) {
    this.exportDir = exportDir
  }

  /**
   * Write content atomically: write to .tmp, then rename.
   */
  async writeFile(relativePath: string, content: string): Promise<string> {
    const fullPath = path.join(this.exportDir, relativePath)
    await fs.mkdir(path.dirname(fullPath), { recursive: true })

    const tmpPath = fullPath + ".tmp." + Date.now()
    await fs.writeFile(tmpPath, content, "utf-8")
    await fs.rename(tmpPath, fullPath)

    return fullPath
  }

  /**
   * Write JSON file atomically with pretty-printing.
   */
  async writeJSON(relativePath: string, data: unknown): Promise<string> {
    return this.writeFile(relativePath, JSON.stringify(data, null, 2))
  }
}

/**
 * Manages the export index.json file.
 */
export class ExportIndexManager {
  private indexPath: string

  constructor(exportDir: string) {
    this.indexPath = path.join(exportDir, "index.json")
  }

  async read(): Promise<ExportIndex> {
    try {
      const text = await fs.readFile(this.indexPath, "utf-8")
      const parsed = JSON.parse(text)
      return ExportIndexSchema.parse(parsed)
    } catch {
      return { version: 1, updatedAt: Date.now(), exports: [] }
    }
  }

  async save(index: ExportIndex): Promise<void> {
    await fs.mkdir(path.dirname(this.indexPath), { recursive: true })
    const tmpPath = this.indexPath + ".tmp." + Date.now()
    await fs.writeFile(tmpPath, JSON.stringify(index, null, 2), "utf-8")
    await fs.rename(tmpPath, this.indexPath)
  }

  /**
   * Check if a duplicate export already exists.
   * Dedup key: {sessionID, sessionUpdatedAt, formatsHash, configHash}
   */
  async findDuplicate(
    sessionID: string,
    sessionUpdatedAt: number,
    formats: string[],
  ): Promise<ExportIndexEntry | undefined> {
    const index = await this.read()
    const formatsHash = [...formats].sort().join(",")
    return index.exports.find(
      (e) =>
        e.sessionID === sessionID &&
        e.sessionUpdatedAt === sessionUpdatedAt &&
        [...e.formats].sort().join(",") === formatsHash,
    )
  }

  /**
   * Add or update an export entry.
   */
  async upsertEntry(entry: ExportIndexEntry): Promise<void> {
    const index = await this.read()
    const existingIdx = index.exports.findIndex((e) => e.exportID === entry.exportID)
    if (existingIdx >= 0) {
      index.exports[existingIdx] = entry
    } else {
      index.exports.push(entry)
    }
    index.updatedAt = Date.now()
    await this.save(index)
  }

  /**
   * List exports with optional quality filter.
   */
  async list(limit?: number, qualityTier?: QualityTier): Promise<ExportIndexEntry[]> {
    const index = await this.read()
    let results = [...index.exports]
    if (qualityTier) {
      results = results.filter((e) => e.qualityTier === qualityTier)
    }
    results.sort((a, b) => b.exportedAt - a.exportedAt)
    if (limit && limit > 0) {
      results = results.slice(0, limit)
    }
    return results
  }
}
