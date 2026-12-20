#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { APP_NAME, APP_VERSION } from "./config.js";
import { errorMessage } from "./errors.js";
import { createServer } from "./server.js";
import { MyCarService } from "./service.js";

const HELP = `${APP_NAME} ${APP_VERSION}

Usage:
  mycar-mobi-mcp                      Start the MCP server over stdio (default)
  mycar-mobi-mcp serve                Same as above
  mycar-mobi-mcp login [--timeout S]  Open a browser window and sign in to MyCar.Mobi
  mycar-mobi-mcp login --uid ID       Save an existing Firebase uid instead
  mycar-mobi-mcp status               Show local sign-in status
  mycar-mobi-mcp logout               Remove the saved local session
  mycar-mobi-mcp export [FILE]        Save a sanitized JSON backup of the account
  mycar-mobi-mcp --help               Show this help
  mycar-mobi-mcp --version            Show version

Options:
  --uid ID         Firebase uid to save without a browser
  --timeout S      Browser sign-in timeout in seconds (default 300)

Environment:
  MYCAR_CONFIG_DIR    Directory for session.json and backups
                      (default: $XDG_CONFIG_HOME/mycar-mobi-mcp or ~/.config/mycar-mobi-mcp)
  MYCAR_CHROME_PATH   Path to Chrome/Chromium for browser sign-in
  MYCAR_CHROME_PROFILE_DIR  Dedicated Chrome profile for browser sign-in
                      (default: chrome-profile/ in the config dir)
  MYCAR_API_BASE      Override https://mycar.mobi/db
  MYCAR_APP_URL       Override https://app.mycar.mobi/

Password sign-in is available through the mycar_auth_login MCP tool (method="credentials").
`;

class UsageError extends Error {}

function parseLoginArgs(args: string[]): { uid?: string; timeoutMs: number } {
  let uid: string | undefined;
  let timeoutRaw: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--uid" || arg === "--timeout") {
      const value = args[index + 1];
      if (value === undefined || value.startsWith("--")) throw new UsageError(`Option ${arg} requires a value.`);
      if (arg === "--uid") uid = value;
      else timeoutRaw = value;
      index += 1;
    } else if (arg.startsWith("--uid=")) {
      const value = arg.slice("--uid=".length);
      if (!value) throw new UsageError("Option --uid requires a value.");
      uid = value;
    } else if (arg.startsWith("--timeout=")) {
      const value = arg.slice("--timeout=".length);
      if (!value) throw new UsageError("Option --timeout requires a value.");
      timeoutRaw = value;
    } else {
      throw new UsageError(`Unknown option: ${arg}`);
    }
  }
  let timeoutMs = 300_000;
  if (timeoutRaw !== undefined) {
    const seconds = Number(timeoutRaw);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new UsageError("Option --timeout must be a positive number of seconds.");
    timeoutMs = Math.round(seconds * 1000);
  }
  return { uid, timeoutMs };
}

async function runLogin(service: MyCarService, args: string[]): Promise<number> {
  const { uid, timeoutMs } = parseLoginArgs(args);

  if (uid !== undefined) {
    await service.authLogin({ method: "uid", uid });
    process.stdout.write(`Signed in (uid). Session saved to ${service.sessions.file}\n`);
    return 0;
  }

  process.stdout.write("Opening the MyCar.Mobi sign-in page in a browser window...\n");
  const result = await service.authLogin({ method: "browser", timeoutMs });
  process.stdout.write(
    `Signed in${result.email ? ` as ${String(result.email)}` : ""}. Session saved to ${service.sessions.file}\n`,
  );
  return 0;
}

async function main(): Promise<number> {
  const [command = "serve", ...args] = process.argv.slice(2);

  if (command === "--help" || command === "-h" || command === "help") {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    process.stdout.write(`${APP_VERSION}\n`);
    return 0;
  }

  const service = new MyCarService();

  if (command === "login") return runLogin(service, args);

  if (command === "status") {
    const status = service.authStatus();
    process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
    return 0;
  }

  if (command === "logout") {
    service.authLogout();
    process.stdout.write("Signed out; local session removed.\n");
    return 0;
  }

  if (command === "export") {
    const file = args[0];
    const result = await service.exportData();
    let exportedTo = String(result.backupPath);
    if (file) {
      const target = path.resolve(file);
      fs.writeFileSync(target, `${JSON.stringify(result.data, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
      try {
        fs.chmodSync(target, 0o600);
      } catch {
        // best effort on platforms without POSIX permissions
      }
      exportedTo = target;
    }
    process.stdout.write(`${JSON.stringify({ exportedTo, backupPath: result.backupPath, summary: result.summary }, null, 2)}\n`);
    return 0;
  }

  if (command === "serve" || command === "mcp") {
    const server = createServer(service);
    const transport = new StdioServerTransport();
    await server.connect(transport);
    process.stderr.write(`[${APP_NAME}] MCP server ${APP_VERSION} ready on stdio\n`);
    return 0;
  }

  process.stderr.write(`Unknown command: ${command}\n\n${HELP}`);
  return 2;
}

main()
  .then((code) => {
    if (code !== 0) process.exitCode = code;
  })
  .catch((error: unknown) => {
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n\n${HELP}`);
      process.exitCode = 2;
      return;
    }
    process.stderr.write(`${errorMessage(error)}\n`);
    process.exitCode = 1;
  });
