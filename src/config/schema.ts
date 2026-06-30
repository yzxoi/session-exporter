import path from "path"
import { PluginConfigSchema, type PluginConfig, DEFAULT_CONFIG } from "../lib/types"

export class ConfigManager {
  private config: PluginConfig = DEFAULT_CONFIG
  private configAccessor: { get(): Promise<Record<string, any>>; set(values: Record<string, any>): Promise<void> }

  constructor(accessor: { get(): Promise<Record<string, any>>; set(values: Record<string, any>): Promise<void> }) {
    this.configAccessor = accessor
  }

  async load(): Promise<PluginConfig> {
    try {
      const raw = await this.configAccessor.get()
      if (raw && Object.keys(raw).length > 0) {
        const merged = this.mergeDeep({ ...DEFAULT_CONFIG }, raw)
        const parsed = PluginConfigSchema.parse(merged)
        this.config = parsed
      }
    } catch (err) {
      console.warn("[session-exporter] Failed to load config, using defaults:", err)
    }
    return this.config
  }

  get(): PluginConfig {
    return { ...this.config }
  }

  getKey(key: string): unknown {
    const parts = key.split(".")
    let value: unknown = this.config
    for (const part of parts) {
      if (value && typeof value === "object" && part in (value as Record<string, unknown>)) {
        value = (value as Record<string, unknown>)[part]
      } else {
        return undefined
      }
    }
    return value
  }

  async setKey(key: string, value: unknown): Promise<void> {
    const parts = key.split(".")
    const obj: Record<string, any> = {}
    let current = obj
    for (let i = 0; i < parts.length - 1; i++) {
      current[parts[i]] = {}
      current = current[parts[i]]
    }
    current[parts[parts.length - 1]] = value

    const merged = this.mergeDeep(this.mergeDeep({ ...DEFAULT_CONFIG }, this.config), obj)
    const parsed = PluginConfigSchema.parse(merged)
    this.config = parsed

    await this.configAccessor.set(parsed)
  }

  async getFullExportDirectory(): Promise<string> {
    const dir = this.config.output.directory
    if (dir.startsWith("~")) {
      const home = process.env.HOME || process.env.USERPROFILE || "~"
      return path.join(home, dir.slice(1))
    }
    return dir
  }

  private mergeDeep(target: Record<string, any>, source: Record<string, any>): Record<string, any> {
    const result = { ...target }
    for (const key of Object.keys(source)) {
      if (source[key] && typeof source[key] === "object" && !Array.isArray(source[key])) {
        result[key] = this.mergeDeep(result[key] || {}, source[key])
      } else {
        result[key] = source[key]
      }
    }
    return result
  }
}
