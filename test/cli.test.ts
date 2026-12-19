import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it } from "vitest";
import { tempDir } from "./helpers.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsxCli = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const cli = path.join(root, "src", "cli.ts");

function runCli(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [tsxCli, cli, ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, MYCAR_CONFIG_DIR: tempDir(), ...env },
    timeout: 20_000,
  });
}

describe("CLI", () => {
  it("prints help and version", () => {
    const help = runCli(["--help"]);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("mycar-mobi-mcp login [--timeout S]");
    expect(help.stdout).toContain("--uid ID");
    expect(help.stdout).toContain("MYCAR_CONFIG_DIR");

    const version = runCli(["--version"]);
    expect(version.status).toBe(0);
    expect(version.stdout.trim()).toBe("0.1.0");
  });

  it("reports signed-out status as JSON", () => {
    const result = runCli(["status"]);
    expect(result.status).toBe(0);
    const parsed = JSON.parse(result.stdout) as { authenticated: boolean; hint: string };
    expect(parsed.authenticated).toBe(false);
    expect(parsed.hint).toContain("mycar_auth_login");
  });

  it("rejects missing option values and unknown commands with exit code 2", () => {
    const missingUid = runCli(["login", "--uid"]);
    expect(missingUid.status).toBe(2);
    expect(missingUid.stderr).toContain("--uid requires a value");

    const missingTimeout = runCli(["login", "--timeout"]);
    expect(missingTimeout.status).toBe(2);
    expect(missingTimeout.stderr).toContain("--timeout requires a value");

    const badTimeout = runCli(["login", "--timeout", "abc"]);
    expect(badTimeout.status).toBe(2);
    expect(badTimeout.stderr).toContain("positive number");

    const unknown = runCli(["frobnicate"]);
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain("Unknown command");

    const unknownLoginFlag = runCli(["login", "--email", "a@b.c", "--password", "x"]);
    expect(unknownLoginFlag.status).toBe(2);
    expect(unknownLoginFlag.stderr).toContain("Unknown option: --email");
  });

  it("logs out an empty config directory", () => {
    const result = runCli(["logout"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Signed out");
  });
});

describe("MCP over stdio", () => {
  it("completes the handshake, lists 41 tools and returns NOT_AUTHENTICATED without a session", async () => {
    const configDir = tempDir();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [tsxCli, cli],
      cwd: root,
      env: { ...process.env, MYCAR_CONFIG_DIR: configDir } as Record<string, string>,
      stderr: "pipe",
    });
    const client = new Client({ name: "cli-test", version: "0.0.1" });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      expect(tools).toHaveLength(41);

      const status = await client.callTool({ name: "mycar_auth_status", arguments: {} });
      const statusText = (status.content as Array<{ text?: string }>).map((item) => item.text ?? "").join("");
      expect(JSON.parse(statusText).authenticated).toBe(false);

      const cars = await client.callTool({ name: "mycar_cars_list", arguments: {} });
      expect(cars.isError).toBe(true);
      const carsText = (cars.content as Array<{ text?: string }>).map((item) => item.text ?? "").join("");
      expect(carsText).toContain("NOT_AUTHENTICATED");
    } finally {
      await client.close();
    }
  }, 30_000);
});
