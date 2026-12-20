import os from "node:os";
import path from "node:path";

export const APP_NAME = "mycar-mobi-mcp";
export const APP_VERSION = "0.1.0";

/** Public web API key embedded in app.mycar.mobi/js/app.js. Not a secret. */
export const FIREBASE_WEB_API_KEY = "AIzaSyBote9SYlJLxGANRIlJBzxqN39dNvKX0Z4";
export const FIREBASE_AUTH_BASE = "https://identitytoolkit.googleapis.com/v1/accounts";

export const MYCAR_APP_URL = "https://app.mycar.mobi/";
export const MYCAR_API_BASE = "https://mycar.mobi/db";

export function apiBaseUrl(): string {
  return (process.env.MYCAR_API_BASE || MYCAR_API_BASE).replace(/\/+$/, "");
}

export function appUrl(): string {
  return process.env.MYCAR_APP_URL || MYCAR_APP_URL;
}

export function configDir(): string {
  if (process.env.MYCAR_CONFIG_DIR) return process.env.MYCAR_CONFIG_DIR;
  if (process.platform === "win32" && process.env.APPDATA) {
    return path.join(process.env.APPDATA, APP_NAME);
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(xdg, APP_NAME);
}

export function sessionFile(): string {
  return path.join(configDir(), "session.json");
}

export function backupsDir(): string {
  return path.join(configDir(), "backups");
}

export function chromeProfileDir(): string {
  if (process.env.MYCAR_CHROME_PROFILE_DIR) return process.env.MYCAR_CHROME_PROFILE_DIR;
  return path.join(configDir(), "chrome-profile");
}
