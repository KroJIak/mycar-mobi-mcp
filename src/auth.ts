import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Browser, Page } from "playwright-core";
import { appUrl, chromeProfileDir, FIREBASE_AUTH_BASE, FIREBASE_WEB_API_KEY } from "./config.js";
import { ApiError, MyCarError, ValidationError } from "./errors.js";
import type { Session } from "./types.js";

export interface LoginProfile {
  uid: string;
  email?: string;
  displayName?: string;
  providerId?: string;
}

export const BROWSER_LOGIN_DEFAULT_MS = 55_000;

/** Absolute deadline for the whole browser login, including launch and navigation. */
export function loginDeadline(timeoutMs: number, now = Date.now()): number {
  return now + timeoutMs;
}

/** Time left before the deadline, never below a small floor for a final attempt. */
export function remainingBudget(deadline: number, now = Date.now(), floorMs = 250): number {
  return Math.max(floorMs, deadline - now);
}

/** Only read localStorage when the browser is back on the MyCar.Mobi origin. */
export function isExpectedOrigin(pageUrl: string, expectedOrigin: string): boolean {
  try {
    return new URL(pageUrl).origin === expectedOrigin;
  } catch {
    return false;
  }
}

export function buildSession(profile: LoginProfile, existing?: Session | null): Session {
  const now = new Date().toISOString();
  const uid = validateUid(profile.uid);
  const clean = (value: unknown): string | undefined => {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return trimmed === "" ? undefined : trimmed;
  };
  return {
    uid,
    email: clean(profile.email) ?? existing?.email,
    displayName: clean(profile.displayName) ?? existing?.displayName,
    providerId: clean(profile.providerId) ?? existing?.providerId,
    activeCarId: existing?.activeCarId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

export function validateUid(uid: string): string {
  const trimmed = uid.trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(trimmed)) {
    throw new ValidationError("uid must be 8-128 characters: letters, digits, underscore or hyphen.");
  }
  return trimmed;
}

function chromeCandidates(): string[] {
  const fromEnv = process.env.MYCAR_CHROME_PATH;
  const platform = process.platform;
  const list = fromEnv ? [fromEnv] : [];
  if (platform === "darwin") {
    list.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
  } else if (platform === "win32") {
    list.push(
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    );
  } else {
    list.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
    );
  }
  return list.filter((candidate) => fs.existsSync(candidate));
}

interface BrowserLoginOptions {
  timeoutMs?: number;
  pollMs?: number;
  url?: string;
  onProgress?: (message: string) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Launch a regular Chrome window (no Playwright automation flags) with its own
 * persistent profile and a DevTools port. Google rejects sign-in from
 * Playwright-launched browsers, but a normal Chrome attached over CDP works.
 */
export function buildChromeArgs(profileDir: string, url: string): string[] {
  return [
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-search-engine-choice-screen",
    "--hide-crash-restore-bubble",
    "--window-size=1280,900",
    "--new-window",
    url,
  ];
}

/** Chrome writes "<port>\n<browser websocket path>" into DevToolsActivePort. */
export function parseDevToolsActivePort(content: string): number | null {
  const first = content.split(/\r?\n/)[0]?.trim() ?? "";
  const port = Number(first);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
}

async function waitForExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (child.exitCode !== null) return true;
  return new Promise((resolve) => {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (exited: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      child.off("exit", onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    timer = setTimeout(() => finish(child.exitCode !== null), timeoutMs);
    child.once("exit", onExit);
  });
}

async function waitForDevToolsPort(
  profileDir: string,
  deadline: number,
  child: ChildProcess,
  getSpawnError: () => Error | undefined,
): Promise<number> {
  const file = path.join(profileDir, "DevToolsActivePort");
  while (Date.now() < deadline) {
    const spawnError = getSpawnError();
    if (spawnError) throw spawnError;
    if (child.exitCode !== null) {
      throw new MyCarError(
        "BROWSER_UNAVAILABLE",
        `Chrome exited with code ${child.exitCode} before opening its debugging port (is another window using the MyCar profile still open?).`,
      );
    }
    try {
      const port = parseDevToolsActivePort(fs.readFileSync(file, "utf8"));
      if (port !== null) return port;
    } catch {
      // The file is written after Chrome starts; keep polling.
    }
    await sleep(100);
  }
  throw new MyCarError("LOGIN_TIMEOUT", "Chrome did not open its debugging port in time.");
}

async function readProfileFromPage(page: Page): Promise<LoginProfile | null> {
  const profile = await page
    .evaluate(() => {
      try {
        const raw = localStorage.getItem("Settings");
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { user?: { uid?: string; email?: string; displayName?: string; providerId?: string } };
        const user = parsed?.user;
        if (!user?.uid) return null;
        return {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          providerId: user.providerId,
        };
      } catch {
        return null;
      }
    })
    .catch(() => null);
  if (!profile || typeof profile.uid !== "string") return null;
  return {
    uid: profile.uid,
    email: typeof profile.email === "string" ? profile.email.trim() || undefined : undefined,
    displayName: typeof profile.displayName === "string" ? profile.displayName.trim() || undefined : undefined,
    providerId: typeof profile.providerId === "string" ? profile.providerId.trim() || undefined : undefined,
  };
}

function browserUnavailable(launchErrors: string[]): MyCarError {
  const details = launchErrors.length > 0 ? launchErrors.join("; ") : "login timeout reached before the browser started";
  const headless = process.platform !== "win32" && process.platform !== "darwin" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
  const hint = headless
    ? "No graphical display is available (DISPLAY/WAYLAND_DISPLAY is not set)."
    : "Could not start a visible Chrome/Chromium window.";
  return new MyCarError(
    "BROWSER_UNAVAILABLE",
    `${hint} Run \`mycar-mobi-mcp login\` from a desktop session, set MYCAR_CHROME_PATH, or use mycar_auth_login with method="uid". Details: ${details}`,
  );
}

/**
 * Opens a regular Chrome window with a dedicated persistent profile, lets the
 * user sign in on app.mycar.mobi (Google, Yandex, e-mail or QR), then reads the
 * uid from localStorage.Settings.user over the DevTools protocol.
 */
export async function loginWithBrowser(options: BrowserLoginOptions = {}): Promise<LoginProfile> {
  const timeoutMs = options.timeoutMs ?? BROWSER_LOGIN_DEFAULT_MS;
  const pollMs = options.pollMs ?? 500;
  const url = options.url ?? appUrl();
  const expectedOrigin = new URL(url).origin;
  const deadline = loginDeadline(timeoutMs);
  const log = options.onProgress ?? (() => {});

  let chromium: typeof import("playwright-core").chromium;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch (error) {
    throw new MyCarError(
      "BROWSER_UNAVAILABLE",
      `playwright-core is not installed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const candidates = chromeCandidates();
  if (candidates.length === 0) {
    throw browserUnavailable(["Chrome/Chromium executable was not found"]);
  }

  const profileDir = chromeProfileDir();
  let browser: Browser | undefined;
  let child: ChildProcess | undefined;
  const launchErrors: string[] = [];

  for (const executablePath of candidates) {
    if (deadline - Date.now() <= 1000) break;
    try {
      fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
      fs.chmodSync(profileDir, 0o700);
    } catch {
      // best effort on platforms without POSIX permissions
    }
    const devToolsFile = path.join(profileDir, "DevToolsActivePort");
    try {
      fs.rmSync(devToolsFile, { force: true });
    } catch {
      // ignore stale file errors
    }

    let spawnError: Error | undefined;
    let candidate: ChildProcess;
    try {
      candidate = spawn(executablePath, buildChromeArgs(profileDir, url), { stdio: "ignore" });
    } catch (error) {
      launchErrors.push(`${executablePath}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
      continue;
    }
    candidate.once("error", (error) => {
      spawnError = error;
    });

    try {
      const portDeadline = Math.min(deadline, Date.now() + 15_000);
      const port = await waitForDevToolsPort(profileDir, portDeadline, candidate, () => spawnError);
      const connected = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
        timeout: remainingBudget(deadline, Date.now(), 500),
      });
      browser = connected;
      child = candidate;
      break;
    } catch (error) {
      if (candidate.exitCode === null) candidate.kill("SIGTERM");
      if (Date.now() >= deadline) {
        throw new MyCarError(
          "LOGIN_TIMEOUT",
          `Sign-in was not completed within ${Math.round(timeoutMs / 1000)} seconds. Run \`mycar-mobi-mcp login\` in a terminal for a longer browser window (5 minutes by default).`,
        );
      }
      launchErrors.push(`${executablePath}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }

  if (!browser || !child) {
    throw browserUnavailable(launchErrors);
  }

  const startedAt = Date.now();
  try {
    const context = browser.contexts()[0];
    if (!context) throw new MyCarError("BROWSER_UNAVAILABLE", "Chrome opened without a browser context.");
    log(`Opening ${url} — sign in to MyCar.Mobi in the browser window...`);

    let signInClicked = false;
    let lastClickAttempt = 0;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new MyCarError("LOGIN_CANCELLED", "Browser window was closed before sign-in completed.");
      }
      const pages = context.pages();
      if (pages.length === 0 && Date.now() - startedAt > 1500) {
        throw new MyCarError("LOGIN_CANCELLED", "Browser window was closed before sign-in completed.");
      }
      const appPages = pages.filter((page) => isExpectedOrigin(page.url(), expectedOrigin));
      for (const page of appPages) {
        const profile = await readProfileFromPage(page);
        if (profile) {
          try {
            const uid = validateUid(profile.uid);
            log("Signed in, reading profile...");
            return { ...profile, uid };
          } catch {
            // Ignore malformed uid values and keep waiting for a real sign-in.
          }
        }
      }
      // Best-effort: open the login dialog if the page is in guest mode.
      if (!signInClicked && appPages.length > 0 && Date.now() - startedAt > 1200 && Date.now() - lastClickAttempt > 1000) {
        lastClickAttempt = Date.now();
        const clicked = await appPages[0]
          .evaluate(() => {
            const link = document.querySelector("a.signIn") as HTMLElement | null;
            if (link && link.offsetParent !== null) {
              link.click();
              return true;
            }
            return false;
          })
          .catch(() => false);
        if (clicked) signInClicked = true;
      }
      await sleep(pollMs);
    }
    throw new MyCarError(
      "LOGIN_TIMEOUT",
      `Sign-in was not completed within ${Math.round(timeoutMs / 1000)} seconds. Run \`mycar-mobi-mcp login\` in a terminal for a longer browser window (5 minutes by default).`,
    );
  } finally {
    await browser.close().catch(() => {});
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      const exited = await waitForExit(child, 2000);
      if (!exited && child.exitCode === null) child.kill("SIGKILL");
    }
  }
}

interface FirebaseErrorResponse {
  error?: { message?: string };
}

async function firebaseRequest(endpoint: "signInWithPassword" | "signUp", email: string, password: string): Promise<LoginProfile> {
  const response = await fetch(`${FIREBASE_AUTH_BASE}:${endpoint}?key=${FIREBASE_WEB_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown> & FirebaseErrorResponse;
  if (!response.ok || typeof payload.localId !== "string") {
    const code = payload.error?.message || `HTTP ${response.status}`;
    if (code === "EMAIL_NOT_FOUND" && endpoint === "signInWithPassword") {
      throw new MyCarError(
        "EMAIL_NOT_FOUND",
        "No password account exists for this e-mail. If the account was created with Google/Yandex, use browser login. To register a password account, pass createAccount=true.",
      );
    }
    const messages: Record<string, string> = {
      INVALID_PASSWORD: "Wrong password.",
      INVALID_LOGIN_CREDENTIALS: "Wrong e-mail or password.",
      EMAIL_EXISTS: "An account with this e-mail already exists.",
      WEAK_PASSWORD: "Password is too weak (Firebase requires at least 6 characters).",
      TOO_MANY_ATTEMPTS_TRY_LATER: "Too many attempts, try again later.",
    };
    throw new MyCarError("AUTH_FAILED", messages[code] ?? `Firebase auth failed: ${code}`);
  }
  return {
    uid: payload.localId,
    email: typeof payload.email === "string" ? payload.email : email,
    providerId: "password",
  };
}

export async function loginWithCredentials(
  email: string,
  password: string,
  options: { createAccount?: boolean } = {},
): Promise<LoginProfile> {
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ValidationError("Invalid e-mail address.");
  if (!password) throw new ValidationError("Password is required.");
  try {
    return await firebaseRequest("signInWithPassword", email, password);
  } catch (error) {
    if (error instanceof MyCarError && error.code === "EMAIL_NOT_FOUND" && options.createAccount) {
      return await firebaseRequest("signUp", email, password);
    }
    if (error instanceof ApiError) throw error;
    throw error;
  }
}

export function loginWithUid(uid: string): LoginProfile {
  return { uid: validateUid(uid), providerId: "uid" };
}
