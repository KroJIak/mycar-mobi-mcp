import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SessionStore } from "../src/session.js";
import { TEST_UID, tempDir } from "./helpers.js";

const mode = (file: string) => fs.statSync(file).mode & 0o777;

describe("SessionStore", () => {
  it("returns null when there is no session file", () => {
    const store = new SessionStore({ dir: tempDir() });
    expect(store.load()).toBeNull();
  });

  it("saves and loads a session with 0600 permissions", () => {
    const dir = tempDir();
    const store = new SessionStore({ dir });
    const now = new Date().toISOString();
    store.save({ uid: TEST_UID, email: "driver@example.com", createdAt: now, updatedAt: now });
    const loaded = store.load();
    expect(loaded?.uid).toBe(TEST_UID);
    expect(loaded?.email).toBe("driver@example.com");
    expect(store.file).toBe(path.join(dir, "session.json"));
    if (process.platform !== "win32") {
      expect(mode(store.file)).toBe(0o600);
      expect(mode(dir)).toBe(0o700);
    }
  });

  it("updates fields without losing the uid", () => {
    const store = new SessionStore({ dir: tempDir() });
    const now = new Date().toISOString();
    store.save({ uid: TEST_UID, email: "a@example.com", createdAt: now, updatedAt: now });
    const updated = store.update({ activeCarId: 123 });
    expect(updated.uid).toBe(TEST_UID);
    expect(updated.email).toBe("a@example.com");
    expect(updated.activeCarId).toBe(123);
  });

  it("clears the session", () => {
    const store = new SessionStore({ dir: tempDir() });
    const now = new Date().toISOString();
    store.save({ uid: TEST_UID, createdAt: now, updatedAt: now });
    store.clear();
    expect(store.load()).toBeNull();
    expect(fs.existsSync(store.file)).toBe(false);
  });

  it("ignores corrupt or invalid session files", () => {
    const dir = tempDir();
    const store = new SessionStore({ dir });
    fs.writeFileSync(store.file, "{not-json", "utf8");
    expect(store.load()).toBeNull();
    fs.writeFileSync(store.file, JSON.stringify({ email: "driver@example.com" }), "utf8");
    expect(store.load()).toBeNull();
    fs.writeFileSync(store.file, JSON.stringify({ uid: "   " }), "utf8");
    expect(store.load()).toBeNull();
  });

  it("throws when updating without a session", () => {
    const store = new SessionStore({ dir: tempDir() });
    expect(() => store.update({ activeCarId: 1 })).toThrow(/No saved/);
  });

  it("writes backups into backups/ with 0600 permissions", () => {
    const dir = tempDir();
    const store = new SessionStore({ dir });
    const file = store.writeBackup({ hello: "world" }, "test reason!");
    expect(path.dirname(file)).toBe(path.join(dir, "backups"));
    expect(path.basename(file)).toMatch(/^state-.*-test_reason_.json$/);
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual({ hello: "world" });
    if (process.platform !== "win32") expect(mode(file)).toBe(0o600);
  });
});
