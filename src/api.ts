import { apiBaseUrl } from "./config.js";
import { normalizeState } from "./domain.js";
import { ApiError, NotFoundError, ValidationError } from "./errors.js";
import type { MyCarState } from "./types.js";

export interface MyCarApiOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class MyCarApi {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: MyCarApiOptions = {}) {
    this.baseUrl = (options.baseUrl ?? apiBaseUrl()).replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 20000;
  }

  private async postForm(endpoint: string, params: Record<string, string>): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params).toString(),
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        throw new ApiError(`MyCar API ${endpoint} responded with HTTP ${response.status}: ${text.slice(0, 200)}`, response.status);
      }
      return text;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new ApiError(`MyCar API ${endpoint} timed out after ${this.timeoutMs} ms.`);
      }
      throw new ApiError(`MyCar API ${endpoint} request failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async getState(uid: string): Promise<MyCarState> {
    const text = await this.postForm("get.php", { uid });
    const trimmed = text.trim();
    if (trimmed === "0" || trimmed === "") {
      throw new NotFoundError("MyCar account was not found (or has no data) for the saved uid. Try signing in again.");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new ValidationError("MyCar get.php returned invalid JSON.");
    }
    return normalizeState(parsed);
  }

  async getDate(uid: string): Promise<string> {
    const text = await this.postForm("get.php", { uid, date: "true" });
    const trimmed = text.trim();
    if (trimmed === "0" || trimmed === "") {
      throw new NotFoundError("MyCar account was not found for the saved uid. Try signing in again.");
    }
    return trimmed;
  }

  private static isOk(text: string): boolean {
    const trimmed = text.trim();
    return trimmed === "200" || /^2\d\d$/.test(trimmed) || trimmed === "1";
  }

  async saveState(uid: string, state: MyCarState): Promise<void> {
    const date = String(Date.now());
    const text = await this.postForm("set.php", {
      uid,
      CarsData: JSON.stringify(state.CarsData),
      Stock: JSON.stringify(state.Stock),
      Notes: JSON.stringify(state.Notes),
      Settings: JSON.stringify(state.Settings),
      date,
    });
    if (!MyCarApi.isOk(text)) {
      throw new ApiError(`MyCar set.php rejected the save: ${text.trim().slice(0, 200)}`);
    }
    // Mirror the web client: after a full save it sends a touch request so other
    // devices see the new timestamp. The data is already stored, so a failed
    // touch is reported as a warning instead of failing (and retrying) the save.
    try {
      const touch = await this.postForm("set.php", { uid, date });
      if (!MyCarApi.isOk(touch)) {
        process.stderr.write(`[mycar-mobi-mcp] warning: set.php touch returned ${touch.trim().slice(0, 80)}\n`);
      }
    } catch (error) {
      process.stderr.write(
        `[mycar-mobi-mcp] warning: set.php touch failed: ${error instanceof Error ? error.message : String(error)}\n`,
      );
    }
  }
}
