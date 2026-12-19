import fs from "node:fs";
import path from "node:path";
import { backupsDir, configDir, sessionFile } from "./config.js";
import { MyCarError } from "./errors.js";
import type { Session } from "./types.js";

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // best effort (e.g. Windows)
  }
}

export class SessionStore {
  readonly file: string;
  readonly dir: string;

  constructor(options: { file?: string; dir?: string } = {}) {
    this.dir = options.dir ?? configDir();
    this.file = options.file ?? (options.dir ? path.join(options.dir, "session.json") : sessionFile());
  }

  load(): Session | null {
    try {
      if (!fs.existsSync(this.file)) return null;
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as unknown;
      if (!raw || typeof raw !== "object") return null;
      const candidate = raw as Partial<Session>;
      if (typeof candidate.uid !== "string" || candidate.uid.trim() === "") return null;
      return {
        uid: candidate.uid,
        email: typeof candidate.email === "string" ? candidate.email : undefined,
        displayName: typeof candidate.displayName === "string" ? candidate.displayName : undefined,
        providerId: typeof candidate.providerId === "string" ? candidate.providerId : undefined,
        activeCarId: typeof candidate.activeCarId === "number" ? candidate.activeCarId : undefined,
        createdAt: typeof candidate.createdAt === "string" ? candidate.createdAt : new Date().toISOString(),
        updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  save(session: Session): void {
    ensureDir(this.dir);
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(session, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, this.file);
    try {
      fs.chmodSync(this.file, 0o600);
    } catch {
      // best effort
    }
  }

  update(patch: Partial<Session>): Session {
    const current = this.load();
    if (!current) throw new MyCarError("NOT_AUTHENTICATED", "No saved MyCar.Mobi session.");
    const next: Session = { ...current, ...patch, uid: patch.uid ?? current.uid, updatedAt: new Date().toISOString() };
    this.save(next);
    return next;
  }

  clear(): void {
    try {
      if (fs.existsSync(this.file)) fs.unlinkSync(this.file);
    } catch {
      // ignore
    }
  }

  writeBackup(state: unknown, reason: string): string {
    const dir = path.join(this.dir, "backups");
    ensureDir(dir);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(dir, `state-${stamp}-${reason.replace(/[^a-z0-9_-]/gi, "_")}.json`);
    fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      // best effort
    }
    return file;
  }
}

export function defaultBackupsDir(): string {
  return backupsDir();
}
