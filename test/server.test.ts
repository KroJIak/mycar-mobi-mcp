import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";
import { CAR_ID, TEST_UID, makeService } from "./helpers.js";

async function connect(service = makeService().service) {
  const server = createServer(service);
  const client = new Client({ name: "test-client", version: "0.0.1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server };
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const content = result.content as Array<{ type: string; text?: string }>;
  return content.map((item) => item.text ?? "").join("\n");
}

describe("MCP server", () => {
  it("lists the expected tools with annotations", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name);
    for (const expected of [
      "mycar_auth_login",
      "mycar_auth_status",
      "mycar_auth_logout",
      "mycar_sync",
      "mycar_cars_list",
      "mycar_car_get",
      "mycar_car_select",
      "mycar_car_create",
      "mycar_car_update",
      "mycar_car_archive",
      "mycar_car_delete",
      "mycar_events_list",
      "mycar_event_get",
      "mycar_event_add",
      "mycar_fuel_add",
      "mycar_service_add",
      "mycar_other_add",
      "mycar_probeg_add",
      "mycar_event_update",
      "mycar_event_delete",
      "mycar_reminders_list",
      "mycar_reminder_add",
      "mycar_reminder_update",
      "mycar_reminder_complete",
      "mycar_reminder_delete",
      "mycar_details_list",
      "mycar_detail_add",
      "mycar_detail_update",
      "mycar_detail_follow",
      "mycar_detail_delete",
      "mycar_stock_list",
      "mycar_stock_add",
      "mycar_stock_update",
      "mycar_stock_delete",
      "mycar_notes_list",
      "mycar_note_save",
      "mycar_note_delete",
      "mycar_settings_get",
      "mycar_settings_update",
      "mycar_export",
    ]) {
      expect(names).toContain(expected);
    }
    const readTool = tools.find((tool) => tool.name === "mycar_cars_list");
    expect(readTool?.annotations?.readOnlyHint).toBe(true);
    const deleteTool = tools.find((tool) => tool.name === "mycar_car_delete");
    expect(deleteTool?.annotations?.destructiveHint).toBe(true);
    const exportTool = tools.find((tool) => tool.name === "mycar_export");
    expect(exportTool?.annotations?.readOnlyHint).toBe(false);
  });

  it("returns structured JSON text for a read tool", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "mycar_cars_list", arguments: {} });
    expect(result.isError).toBeFalsy();
    const parsed = JSON.parse(textOf(result)) as { cars: Array<{ id: number }> };
    expect(parsed.cars[0].id).toBe(CAR_ID);
  });

  it("returns isError with a login hint when not authenticated", async () => {
    const { service } = makeService({ authenticated: false });
    const { client } = await connect(service);
    const result = await client.callTool({ name: "mycar_cars_list", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("NOT_AUTHENTICATED");
    expect(textOf(result)).toContain("mycar_auth_login");
  });

  it("runs the fuel shortcut and event list through the MCP protocol", async () => {
    const { client } = await connect();
    const added = await client.callTool({
      name: "mycar_fuel_add",
      arguments: { date: "2026-12-15T18:30", volume: 35, price: 60, probeg: 120450, full: true },
    });
    expect(added.isError).toBeFalsy();
    const event = JSON.parse(textOf(added)).event as { id: number; wallet: string; type: string };
    expect(event.wallet).toBe("2100");
    expect(event.type).toBe("gasoline");

    const list = await client.callTool({ name: "mycar_events_list", arguments: { event: "fuel" } });
    const parsed = JSON.parse(textOf(list)) as { total: number; events: Array<{ id: number }> };
    expect(parsed.total).toBe(1);
    expect(parsed.events[0].id).toBe(event.id);
  });

  it("returns a tool error for invalid input instead of throwing", async () => {
    const { client } = await connect();
    const result = await client.callTool({
      name: "mycar_event_add",
      arguments: { event: "fuel", volume: 10, price: 50, probeg: 119000 },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("VALIDATION_ERROR");
  });

  it("validates tool input against the schema", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: "mycar_car_delete", arguments: { carId: "abc" } });
    expect(result.isError).toBe(true);
  });

  it("supports the sync tool without exposing tokens or writing backups", async () => {
    const { service, dir } = makeService();
    const { client } = await connect(service);
    const result = await client.callTool({ name: "mycar_sync", arguments: {} });
    const text = textOf(result);
    expect(text).not.toContain("google-secret");
    expect(text).not.toContain(TEST_UID);
    const parsed = JSON.parse(text) as { synced: boolean; summary: { cars: number }; serverDate: string };
    expect(parsed.synced).toBe(true);
    expect(parsed.summary.cars).toBe(1);
    expect(parsed.serverDate).toBe("1797677999000");
    const backups = path.join(dir, "backups");
    expect(!fs.existsSync(backups) || fs.readdirSync(backups).length === 0).toBe(true);
  });
});
