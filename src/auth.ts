import fs from "node:fs";
import { appUrl, FIREBASE_AUTH_BASE, FIREBASE_WEB_API_KEY } from "./config.js";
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

/**
 * Opens a visible browser, lets the user sign in on app.mycar.mobi, then reads
 * the uid from localStorage.Settings.user. Nothing is sent to third parties.
 */
export async function loginWithBrowser(options: BrowserLoginOptions = {}): Promise<LoginProfile> {
  const timeoutMs = options.timeoutMs ?? BROWSER_LOGIN_DEFAULT_MS;
  const pollMs = options.pollMs ?? 1000;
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

  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  const launchErrors: string[] = [];
  const attempts: Array<{ channel?: string; executablePath?: string }> = [{ channel: "chrome" }];
  for (const executablePath of chromeCandidates()) attempts.push({ executablePath });

  for (const attempt of attempts) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    try {
      browser = await chromium.launch({ headless: false, timeout: left, ...attempt });
      break;
    } catch (error) {
      launchErrors.push(`${attempt.channel ?? attempt.executablePath}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    }
  }

  if (!browser) {
    const details = launchErrors.length > 0 ? launchErrors.join("; ") : "login timeout reached before the browser started";
    const headless = process.platform !== "win32" && process.platform !== "darwin" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
    const hint = headless
      ? "No graphical display is available (DISPLAY/WAYLAND_DISPLAY is not set)."
      : "Could not start a visible Chrome/Chromium window.";
    throw new MyCarError(
      "BROWSER_UNAVAILABLE",
      `${hint} Run \`mycar-mobi-mcp login\` from a desktop session, set MYCAR_CHROME_PATH, or use mycar_auth_login with method="uid". Details: ${details}`,
    );
  }

  try {
    const context = await browser.newContext({ viewport: null });
    const page = await context.newPage();
    log(`Opening ${url} — sign in to MyCar.Mobi in the browser window...`);
    await page
      .goto(url, { waitUntil: "domcontentloaded", timeout: Math.min(remainingBudget(deadline, Date.now()), 60_000) })
      .catch(() => {});

    // Best-effort: open the login dialog if the page is in guest mode.
    setTimeout(() => {
      page
        .evaluate(() => {
          const link = document.querySelector("a.signIn") as HTMLElement | null;
          if (link && link.offsetParent !== null) link.click();
        })
        .catch(() => {});
    }, 1500);

    while (Date.now() < deadline) {
      if (page.isClosed()) {
        throw new MyCarError("LOGIN_CANCELLED", "Browser window was closed before sign-in completed.");
      }
      const profile = isExpectedOrigin(page.url(), expectedOrigin)
        ? await page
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
            .catch(() => null)
        : null;

      if (profile && typeof profile.uid === "string") {
        try {
          const uid = validateUid(profile.uid);
          log("Signed in, reading profile...");
          return {
            uid,
            email: typeof profile.email === "string" ? profile.email.trim() || undefined : undefined,
            displayName: typeof profile.displayName === "string" ? profile.displayName.trim() || undefined : undefined,
            providerId: typeof profile.providerId === "string" ? profile.providerId.trim() || undefined : undefined,
          };
        } catch {
          // Ignore malformed uid values and keep waiting for a real sign-in.
        }
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    throw new MyCarError(
      "LOGIN_TIMEOUT",
      `Sign-in was not completed within ${Math.round(timeoutMs / 1000)} seconds. Run \`mycar-mobi-mcp login\` in a terminal for a longer browser window (5 minutes by default).`,
    );
  } finally {
    await browser.close().catch(() => {});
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
