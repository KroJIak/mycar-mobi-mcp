import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import * as z from "zod";
import { APP_NAME, APP_VERSION } from "./config.js";
import { errorMessage } from "./errors.js";
import { MyCarService } from "./service.js";

export const SERVER_INSTRUCTIONS = `MyCar.Mobi is a car-expense tracker (cars, fuel, service, other expenses, reminders, parts, stock, notes).

Rules:
- If a tool fails with NOT_AUTHENTICATED, tell the user they need to sign in and call mycar_auth_login (opens a browser window) or run the CLI command \`mycar-mobi-mcp login\`.
- Never guess ids: read cars/events/reminders first. If multiple cars exist, pass carId or call mycar_car_select.
- Odometer values (probeg) are in the car's own unit (km or mi). Fuel events require volume and price or wallet.
- Destructive tools (delete) and mycar_car_delete require explicit user confirmation; pass confirm=true only after the user agreed.
- Do not expose the saved uid or Settings tokens to the user unless they explicitly ask.`;

type ToolResult = CallToolResult;

function ok(data: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function fail(error: unknown): ToolResult {
  return { content: [{ type: "text", text: errorMessage(error) }], isError: true };
}

function safe<Args>(fn: (args: Args) => Promise<unknown> | unknown) {
  return async (args: Args): Promise<ToolResult> => {
    try {
      return ok(await fn(args));
    } catch (error) {
      return fail(error);
    }
  };
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const ADDITIVE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const MUTATING = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };
const LOCAL = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const carIdArg = z.number().int().positive().optional().describe("Car id. Omit to use the active car (or the only active car).");

const detailEntrySchema = z
  .object({
    n: z.string().optional().describe("Name"),
    info: z.string().optional(),
    information: z.string().optional(),
    a: z.string().optional().describe("Part number"),
    a0: z.string().optional().describe("Original part number"),
    m: z.string().optional().describe("Manufacturer"),
    p: z.union([z.number(), z.string()]).optional().describe("Unit price or work amount"),
    q: z.union([z.number(), z.string()]).optional().describe("Quantity"),
    s: z.union([z.number(), z.string()]).optional().describe("Line total"),
    u: z.enum(["pcs", "l"]).optional(),
    e: z.enum(["work"]).optional().describe("Set to \"work\" for labor lines"),
    type: z.string().optional(),
    season: z.string().optional(),
    f: z.union([z.number(), z.string()]).optional().describe("New detail id reference"),
    f2: z.union([z.number(), z.string()]).optional().describe("Installed detail id reference"),
    d: z.union([z.number(), z.string()]).optional().describe("Stock item id reference"),
  })
  .passthrough();

const historyEntrySchema = z
  .object({
    event: z.enum(["install", "remove"]),
    date: z.string().describe("YYYY-MM-DD"),
    probeg: z.union([z.number(), z.string()]).optional(),
    hours: z.union([z.number(), z.string()]).optional(),
  })
  .passthrough();

const eventBaseArgs = {
  carId: carIdArg,
  date: z.string().optional().describe("YYYY-MM-DDTHH:mm, local time. Defaults to now."),
  probeg: z.number().nonnegative().optional().describe("Odometer reading in the car's unit."),
  hours: z.number().nonnegative().optional().describe("Engine hours."),
  probeg_gasoline: z.number().nonnegative().optional(),
  adress: z.string().optional().describe("Place / address."),
  information: z.string().optional().describe("Comment."),
  force: z.boolean().optional().describe("Skip odometer/date sanity checks."),
};

export function createServer(service = new MyCarService()): McpServer {
  const server = new McpServer(
    { name: APP_NAME, version: APP_VERSION },
    { instructions: SERVER_INSTRUCTIONS },
  );

  // ---------------- auth / service ----------------

  server.registerTool(
    "mycar_auth_status",
    {
      title: "Check MyCar.Mobi sign-in status",
      description:
        "Returns whether a MyCar.Mobi session is saved locally. Does not contact the server. If not signed in, call mycar_auth_login.",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    safe(() => service.authStatus()),
  );

  server.registerTool(
    "mycar_auth_login",
    {
      title: "Sign in to MyCar.Mobi",
      description:
        "Signs in to MyCar.Mobi and saves the session locally. Default method \"browser\" opens a regular Chrome window with a dedicated persistent profile on https://app.mycar.mobi/ and waits until the user signs in there (Google, Yandex, e-mail or QR). The profile is reused, so an existing site session signs in immediately. Alternative methods: \"credentials\" (email+password), \"uid\" (paste an existing Firebase uid). The session is verified against the server before saving. The browser wait defaults to 55 s so it finishes before the 60 s MCP client timeout; for a longer wait run `mycar-mobi-mcp login` in a terminal.",
      inputSchema: {
        method: z.enum(["browser", "credentials", "uid"]).optional().describe("Defaults to browser, or inferred from provided fields."),
        uid: z.string().optional().describe("Firebase uid for method=uid."),
        email: z.string().optional().describe("E-mail for method=credentials."),
        password: z.string().optional().describe("Password for method=credentials."),
        createAccount: z.boolean().optional().describe("With credentials: create a password account if it does not exist."),
        timeoutMs: z.number().int().positive().optional().describe("Browser sign-in timeout in ms, default 55000 (under the 60 s MCP client timeout)."),
      },
      annotations: { ...LOCAL, openWorldHint: true },
    },
    safe((args) => service.authLogin(args)),
  );

  server.registerTool(
    "mycar_auth_me",
    {
      title: "Show MyCar.Mobi account and settings",
      description: "Fetches the signed-in profile from the server: e-mail, name, cars count and app settings. Never returns OAuth tokens.",
      inputSchema: {},
      annotations: READ_ONLY,
    },
    safe(() => service.authMe()),
  );

  server.registerTool(
    "mycar_auth_logout",
    {
      title: "Sign out of MyCar.Mobi",
      description: "Removes the locally saved MyCar.Mobi session. Remote data is not changed.",
      inputSchema: {},
      annotations: { ...LOCAL, destructiveHint: true },
    },
    safe(() => service.authLogout()),
  );

  server.registerTool(
    "mycar_sync",
    {
      title: "Read fresh MyCar.Mobi state",
      description:
        "Read-only fresh fetch from MyCar.Mobi: returns the server timestamp and counts of cars, events, reminders, stock items and notes. There is no local data cache and no backup file is written.",
      inputSchema: {},
      annotations: READ_ONLY,
    },
    safe(() => service.sync()),
  );

  // ---------------- cars ----------------

  server.registerTool(
    "mycar_cars_list",
    {
      title: "List cars",
      description:
        "Lists cars with computed last odometer/hours, event and reminder counts. active=true is set only for the selected car or for the single active car; ambiguous=true means several active cars exist and no car is selected (pass carId or call mycar_car_select).",
      inputSchema: {
        includeArchived: z.boolean().optional().describe("Default true."),
      },
      annotations: READ_ONLY,
    },
    safe(({ includeArchived }) => service.carsList(includeArchived ?? true)),
  );

  server.registerTool(
    "mycar_car_get",
    {
      title: "Get car card",
      description: "Returns the full car card, computed odometer, events (newest first) and reminders.",
      inputSchema: { carId: carIdArg },
      annotations: READ_ONLY,
    },
    safe(({ carId }) => service.carGet(carId)),
  );

  server.registerTool(
    "mycar_car_select",
    {
      title: "Select active car",
      description: "Sets the default car for tools that omit carId. Stored locally only.",
      inputSchema: { carId: z.number().int().positive().describe("Car id from mycar_cars_list.") },
      annotations: { ...LOCAL, idempotentHint: true },
    },
    safe(({ carId }) => service.carSelect(carId)),
  );

  server.registerTool(
    "mycar_car_create",
    {
      title: "Create car",
      description: "Creates a car and makes it the active car. mark is required; fuel defaults to gasoline.",
      inputSchema: {
        mark: z.string().min(1).describe("Brand, e.g. LADA (ВАЗ)."),
        model: z.string().optional(),
        year: z.union([z.number(), z.string()]).optional(),
        fuel: z.enum(["gasoline", "diesel", "gas", "gas_gasoline", "electric", "hybrid"]).optional(),
        way: z.enum(["km", "mi"]).optional().describe("Odometer unit. Defaults from app units (mi for US/UK)."),
        hour: z.boolean().optional().describe("Enable engine-hours tracking."),
        ts: z.enum(["auto", "moto"]).optional().describe("Vehicle kind, default auto."),
      },
      annotations: ADDITIVE,
    },
    safe((args) => service.carCreate(args)),
  );

  server.registerTool(
    "mycar_car_update",
    {
      title: "Update car",
      description:
        "Partially updates a car. Passing probeg/hours records a new odometer event when the value is higher than the current one. Odometer rollback or +25000 jumps are rejected unless force=true.",
      inputSchema: {
        carId: carIdArg,
        mark: z.string().optional(),
        model: z.string().optional(),
        name: z.string().optional(),
        year: z.union([z.number(), z.string()]).optional(),
        fuel: z.enum(["gasoline", "diesel", "gas", "gas_gasoline", "electric", "hybrid"]).optional(),
        engine: z.enum(["", "gasoline", "diesel", "gas", "hybrid", "electric"]).optional(),
        transmission: z.enum(["", "mechanic", "automatic", "robot", "variator"]).optional(),
        volume: z.union([z.number(), z.string()]).optional(),
        power: z.union([z.number(), z.string()]).optional(),
        way: z.enum(["km", "mi"]).optional(),
        hour: z.boolean().optional(),
        hours: z.number().nonnegative().optional(),
        probeg: z.number().nonnegative().optional(),
        volume_tank: z.union([z.number(), z.string()]).optional(),
        volume_tank_gas: z.union([z.number(), z.string()]).optional(),
        oil: z.boolean().optional().describe("Enable oil tracking."),
        tank: z.boolean().optional().describe("Enable fuel-level events."),
        gas: z.boolean().optional().describe("Enable gas equipment."),
        other: z.string().optional(),
        number: z.string().optional().describe("License plate."),
        sts: z.string().optional(),
        vin: z.string().optional(),
        other_number: z.string().optional(),
        osago: z.string().optional(),
        kasko: z.string().optional(),
        start_probeg: z.union([z.number(), z.string()]).optional(),
        start_price: z.union([z.number(), z.string()]).optional(),
        start_date: z.string().optional().describe("YYYY-MM-DD"),
        finish_price: z.union([z.number(), z.string()]).optional(),
        new_probeg: z.union([z.number(), z.string()]).optional(),
        old_probeg: z.union([z.number(), z.string()]).optional(),
        new_probeg_date: z.string().optional(),
        archive: z.boolean().optional(),
        photos: z.array(z.string()).optional(),
        force: z.boolean().optional(),
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: true },
    },
    safe((args) => service.carUpdate(args, args.carId)),
  );

  server.registerTool(
    "mycar_car_archive",
    {
      title: "Archive or unarchive car",
      description: "Moves a car to the archive or restores it. Archived cars keep all data.",
      inputSchema: {
        carId: z.number().int().positive(),
        archive: z.boolean().optional().describe("true (default) to archive, false to restore."),
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: true },
    },
    safe(({ carId, archive }) => service.carArchive(carId, archive ?? true)),
  );

  server.registerTool(
    "mycar_car_delete",
    {
      title: "Delete car (dangerous)",
      description:
        "Permanently deletes a car with all its events and reminders. Writes a backup of the whole account state to the local config directory first. Requires confirm=true after explicit user confirmation.",
      inputSchema: {
        carId: z.number().int().positive(),
        confirm: z.boolean().describe("Must be true; only after the user explicitly agreed."),
      },
      annotations: MUTATING,
    },
    safe(({ carId, confirm }) => service.carDelete(carId, confirm)),
  );

  // ---------------- events ----------------

  server.registerTool(
    "mycar_events_list",
    {
      title: "List events",
      description: "Lists events of a car, newest first, with optional event type filter and pagination.",
      inputSchema: {
        carId: carIdArg,
        event: z.enum(["probeg", "fuel", "oil", "service", "other", "detail", "tank"]).optional(),
        limit: z.number().int().min(1).max(500).optional().describe("Default 50."),
        offset: z.number().int().min(0).optional(),
      },
      annotations: READ_ONLY,
    },
    safe(({ carId, event, limit, offset }) => service.eventsList(carId, { event, limit, offset })),
  );

  server.registerTool(
    "mycar_event_get",
    {
      title: "Get event",
      description: "Returns one event by id.",
      inputSchema: { id: z.number().int(), carId: carIdArg },
      annotations: READ_ONLY,
    },
    safe(({ id, carId }) => service.eventGet(id, carId)),
  );

  server.registerTool(
    "mycar_event_add",
    {
      title: "Add event",
      description:
        "Adds an event. event=fuel|oil needs volume and price or wallet; event=probeg needs probeg; event=service needs type (and optional detailes/wallet); event=other needs name and wallet; event=tank needs type and probeg or hours. Dates are local YYYY-MM-DDTHH:mm and cannot be in the future unless force=true.",
      inputSchema: {
        ...eventBaseArgs,
        event: z.enum(["probeg", "fuel", "oil", "service", "other", "tank"]),
        type: z.string().optional().describe("Fuel type (gasoline/diesel/gas/electric), tank type, or service type."),
        mark: z.string().optional().describe("Fuel brand, e.g. АИ-95."),
        volume: z.number().positive().optional().describe("Litres or kWh."),
        price: z.number().nonnegative().optional().describe("Price per unit."),
        wallet: z.number().nonnegative().optional().describe("Total amount."),
        full: z.boolean().optional().describe("Full tank."),
        tank_volume: z.union([z.number(), z.string()]).optional(),
        tank_volume_before: z.union([z.number(), z.string()]).optional(),
        adblue_volume: z.union([z.number(), z.string()]).optional(),
        adblue_wallet: z.union([z.number(), z.string()]).optional(),
        balls: z.union([z.number(), z.string()]).optional(),
        balls_profit: z.union([z.number(), z.string()]).optional(),
        cond: z.union([z.number(), z.string()]).optional(),
        speed: z.union([z.number(), z.string()]).optional(),
        exp: z.union([z.number(), z.string()]).optional(),
        fuel_lost: z.boolean().optional(),
        fuel_lost_oil: z.boolean().optional(),
        name: z.string().optional().describe("Title for service/other events."),
        detailes: z.array(detailEntrySchema).optional().describe("Works and parts for service events."),
        profit: z.boolean().optional().describe("true for income in other events."),
        walletLock: z.boolean().optional().describe("Lock the service total."),
      },
      annotations: ADDITIVE,
    },
    safe((args) => service.eventAdd(args, args.carId)),
  );

  server.registerTool(
    "mycar_fuel_add",
    {
      title: "Add fuel fill-up",
      description:
        "Shortcut for a fuel event. Provide probeg, and any two of volume, price, wallet: the third is computed (e.g. volume and price compute wallet; price and wallet compute volume). probeg is the odometer at the pump. Use mycar_event_add {event:\"oil\"} for oil.",
      inputSchema: {
        carId: carIdArg,
        date: z.string().optional().describe("YYYY-MM-DDTHH:mm, default now."),
        fuelType: z.enum(["gasoline", "diesel", "gas", "electric"]).optional().describe("Default gasoline."),
        mark: z.string().optional().describe("Fuel brand, e.g. АИ-95."),
        volume: z.number().positive().optional().describe("Litres (or kWh). Optional when both price and wallet are given."),
        price: z.number().nonnegative().optional().describe("Price per litre."),
        wallet: z.number().nonnegative().optional().describe("Total cost."),
        probeg: z.number().nonnegative().describe("Odometer at the pump."),
        full: z.boolean().optional().describe("Full tank."),
        adress: z.string().optional(),
        information: z.string().optional(),
        force: z.boolean().optional(),
      },
      annotations: ADDITIVE,
    },
    safe(({ fuelType, ...args }) =>
      service.eventAdd({ ...args, event: "fuel", type: fuelType ?? "gasoline" }, args.carId),
    ),
  );

  server.registerTool(
    "mycar_service_add",
    {
      title: "Add service event",
      description:
        "Shortcut for a service event (maintenance/repair). type is the service kind, e.g. ТО, Ремонт, Замена, Тюнинг, Запчасть, Диагностика, Шиномонтаж, Другое. wallet can be omitted when detailes contain prices.",
      inputSchema: {
        carId: carIdArg,
        date: z.string().optional().describe("YYYY-MM-DDTHH:mm, default now."),
        type: z.string().min(1).describe("Service type, e.g. ТО or Ремонт."),
        name: z.string().optional(),
        wallet: z.number().nonnegative().optional(),
        probeg: z.number().nonnegative().optional(),
        hours: z.number().nonnegative().optional(),
        adress: z.string().optional(),
        information: z.string().optional(),
        detailes: z.array(detailEntrySchema).optional(),
        walletLock: z.boolean().optional(),
        force: z.boolean().optional(),
      },
      annotations: ADDITIVE,
    },
    safe((args) => service.eventAdd({ ...args, event: "service" }, args.carId)),
  );

  server.registerTool(
    "mycar_other_add",
    {
      title: "Add other expense or income",
      description: "Shortcut for an other event: name and wallet are required. profit=true records income.",
      inputSchema: {
        carId: carIdArg,
        date: z.string().optional().describe("YYYY-MM-DDTHH:mm, default now."),
        name: z.string().min(1),
        wallet: z.number().nonnegative(),
        profit: z.boolean().optional(),
        probeg: z.number().nonnegative().optional(),
        adress: z.string().optional(),
        information: z.string().optional(),
        force: z.boolean().optional(),
      },
      annotations: ADDITIVE,
    },
    safe((args) => service.eventAdd({ ...args, event: "other" }, args.carId)),
  );

  server.registerTool(
    "mycar_probeg_add",
    {
      title: "Add odometer reading",
      description: "Shortcut for a probeg event. The value must not be lower than the current odometer unless force=true.",
      inputSchema: {
        carId: carIdArg,
        date: z.string().optional().describe("YYYY-MM-DDTHH:mm, default now."),
        probeg: z.number().nonnegative(),
        hours: z.number().nonnegative().optional(),
        probeg_gasoline: z.number().nonnegative().optional(),
        information: z.string().optional(),
        force: z.boolean().optional(),
      },
      annotations: ADDITIVE,
    },
    safe((args) => service.eventAdd({ ...args, event: "probeg" }, args.carId)),
  );

  server.registerTool(
    "mycar_event_update",
    {
      title: "Update event",
      description: "Partially updates an event. Only the passed fields change.",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        date: z.string().optional(),
        probeg: z.number().nonnegative().optional(),
        hours: z.number().nonnegative().optional(),
        probeg_gasoline: z.number().nonnegative().optional(),
        type: z.string().optional(),
        mark: z.string().optional(),
        volume: z.number().positive().optional(),
        price: z.number().nonnegative().optional(),
        wallet: z.number().nonnegative().optional(),
        full: z.boolean().optional(),
        name: z.string().optional(),
        adress: z.string().optional(),
        information: z.string().optional(),
        detailes: z.array(detailEntrySchema).optional(),
        profit: z.boolean().optional(),
        archive: z.boolean().optional(),
        tank_volume: z.union([z.number(), z.string()]).optional(),
        tank_volume_before: z.union([z.number(), z.string()]).optional(),
        adblue_volume: z.union([z.number(), z.string()]).optional(),
        adblue_wallet: z.union([z.number(), z.string()]).optional(),
        balls: z.union([z.number(), z.string()]).optional(),
        balls_profit: z.union([z.number(), z.string()]).optional(),
        cond: z.union([z.number(), z.string()]).optional(),
        speed: z.union([z.number(), z.string()]).optional(),
        exp: z.union([z.number(), z.string()]).optional(),
        fuel_lost: z.boolean().optional(),
        fuel_lost_oil: z.boolean().optional(),
        force: z.boolean().optional(),
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: true },
    },
    safe(({ id, carId, ...patch }) => service.eventUpdate(id, patch, carId)),
  );

  server.registerTool(
    "mycar_event_delete",
    {
      title: "Delete event",
      description:
        "Deletes an event by id. Requires confirm=true after explicit user confirmation. If a detail is deleted, references to it are removed from service events and reminders.",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        confirm: z.boolean().describe("Must be true; only after the user explicitly agreed to delete."),
      },
      annotations: MUTATING,
    },
    safe(({ id, carId, confirm }) => service.eventDelete(id, carId, confirm)),
  );

  // ---------------- reminders ----------------

  server.registerTool(
    "mycar_reminders_list",
    {
      title: "List reminders",
      description: "Lists reminders (tasks) of a car.",
      inputSchema: {
        carId: carIdArg,
        includeDone: z.boolean().optional().describe("Default true. false hides reminders already marked done."),
      },
      annotations: READ_ONLY,
    },
    safe(({ carId, includeDone }) => service.remindersList(carId, includeDone ?? true)),
  );

  server.registerTool(
    "mycar_reminder_add",
    {
      title: "Add reminder",
      description:
        "Creates a reminder. event=service requires type; event=other requires only name. Needs at least one positive trigger: date (YYYY-MM-DDTHH:mm), probeg/run (km from task_probeg), run_hours, fuel_volume, tank_volume, probeg_gasoline or probeg_gas. time is a repeat interval like 1year, 6month, 2week, 30day.",
      inputSchema: {
        carId: carIdArg,
        event: z.enum(["service", "other"]),
        type: z.string().optional().describe("Service type, required for event=service."),
        name: z.string().min(1),
        wallet: z.number().nonnegative().optional(),
        adress: z.string().optional(),
        information: z.string().optional(),
        date: z.string().optional().describe("Next trigger date YYYY-MM-DDTHH:mm."),
        time: z.string().optional().describe("Repeat interval: 1year, 6month, 2week, 30day."),
        probeg: z.number().nonnegative().optional().describe("Target odometer."),
        run: z.number().nonnegative().optional().describe("Trigger after this many km from task_probeg."),
        task_date: z.string().optional().describe("Base date YYYY-MM-DD, default today."),
        task_probeg: z.number().nonnegative().optional().describe("Base odometer, default current."),
        task_hours: z.number().nonnegative().optional(),
        hours: z.number().nonnegative().optional(),
        run_hours: z.number().nonnegative().optional(),
        probeg_gasoline: z.number().nonnegative().optional(),
        probeg_gas: z.number().nonnegative().optional(),
        fuel_volume: z.number().nonnegative().optional(),
        tank_volume: z.number().nonnegative().optional(),
        detailes: z.array(detailEntrySchema).optional(),
      },
      annotations: ADDITIVE,
    },
    safe((args) => service.reminderAdd(args, args.carId)),
  );

  server.registerTool(
    "mycar_reminder_update",
    {
      title: "Update reminder",
      description: "Partially updates a reminder.",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        event: z.enum(["service", "other"]).optional(),
        type: z.string().optional(),
        name: z.string().optional(),
        wallet: z.number().nonnegative().optional(),
        adress: z.string().optional(),
        information: z.string().optional(),
        date: z.string().optional(),
        time: z.string().optional(),
        probeg: z.number().nonnegative().optional(),
        run: z.number().nonnegative().optional(),
        task_date: z.string().optional(),
        task_probeg: z.number().nonnegative().optional(),
        task_hours: z.number().nonnegative().optional(),
        hours: z.number().nonnegative().optional(),
        run_hours: z.number().nonnegative().optional(),
        probeg_gasoline: z.number().nonnegative().optional(),
        probeg_gas: z.number().nonnegative().optional(),
        fuel_volume: z.number().nonnegative().optional(),
        tank_volume: z.number().nonnegative().optional(),
        detailes: z.array(detailEntrySchema).optional(),
        done: z.union([z.boolean(), z.string()]).optional(),
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: true },
    },
    safe(({ id, carId, ...patch }) => service.reminderUpdate(id, patch, carId)),
  );

  server.registerTool(
    "mycar_reminder_complete",
    {
      title: "Complete reminder",
      description:
        "Marks a reminder as done. If it repeats by time/odometer/hours, the next trigger is scheduled and done stays false; otherwise done gets the current timestamp. Returns suggestedEvent so the agent can offer to add the matching event.",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        date: z.string().optional().describe("Completion date YYYY-MM-DD, default today."),
        probeg: z.number().nonnegative().optional().describe("Odometer at completion, default current."),
        hours: z.number().nonnegative().optional(),
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: false },
    },
    safe(({ id, carId, ...input }) => service.reminderComplete(id, input, carId)),
  );

  server.registerTool(
    "mycar_reminder_delete",
    {
      title: "Delete reminder",
      description: "Deletes a reminder by id. Requires confirm=true after explicit user confirmation.",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        confirm: z.boolean().describe("Must be true; only after the user explicitly agreed to delete."),
      },
      annotations: MUTATING,
    },
    safe(({ id, carId, confirm }) => service.reminderDelete(id, carId, confirm)),
  );

  // ---------------- details ----------------

  server.registerTool(
    "mycar_details_list",
    {
      title: "List installed parts",
      description: "Lists detail events of a car with an installed flag derived from the last history entry.",
      inputSchema: {
        carId: carIdArg,
        includeArchived: z.boolean().optional().describe("Default true."),
      },
      annotations: READ_ONLY,
    },
    safe(({ carId, includeArchived }) => service.detailsList(carId, includeArchived ?? true)),
  );

  const resourceArgs = {
    probegEnd: z.number().nonnegative().optional().describe("Resource end odometer."),
    probegEnd0: z.number().nonnegative().optional().describe("Resource interval in km."),
    hoursEnd: z.number().nonnegative().optional().describe("Resource end engine hours."),
    hoursEnd0: z.number().nonnegative().optional().describe("Resource interval in engine hours."),
    dateEnd0: z.string().optional().describe("Resource end date YYYY-MM-DD."),
    fuel_volume: z.number().nonnegative().optional().describe("Resource threshold by fuel burned, litres."),
    tank_volume: z.number().nonnegative().optional().describe("Resource threshold by tank volume."),
  };

  const detailBaseArgs = {
    type: z.string().min(1).describe("Category, e.g. Шины, Двигатель, Фильтр, Тормозная система."),
    name: z.string().min(1),
    info: z.string().optional(),
    information: z.string().optional(),
    a: z.string().optional().describe("Part number."),
    a0: z.string().optional().describe("Original part number."),
    m: z.string().optional().describe("Manufacturer."),
    p: z.number().nonnegative().optional().describe("Unit price."),
    q: z.number().nonnegative().optional().describe("Quantity."),
    u: z.enum(["pcs", "l"]).optional(),
    s: z.number().nonnegative().optional().describe("Total price."),
    date: z.string().optional().describe("YYYY-MM-DD, default today."),
    adress: z.string().optional(),
    season: z.enum(["summer", "winter", "all_season"]).optional().describe("Tire season; defaults to all_season for Шины/Tires."),
    ...resourceArgs,
  };

  server.registerTool(
    "mycar_detail_add",
    {
      title: "Add installed part",
      description:
        "Adds a detail event to a car. By default records an install entry in history with the current date/odometer; pass installed=false to skip it.",
      inputSchema: {
        carId: carIdArg,
        ...detailBaseArgs,
        probegStart: z.number().nonnegative().optional(),
        probeg: z.number().nonnegative().optional().describe("Odometer at installation, default current."),
        installed: z.boolean().optional().describe("Default true."),
        history: z.array(historyEntrySchema).optional().describe("Explicit history instead of the automatic install entry."),
      },
      annotations: ADDITIVE,
    },
    safe((args) => service.detailAdd(args, args.carId)),
  );

  server.registerTool(
    "mycar_detail_update",
    {
      title: "Update part",
      description: "Partially updates a detail event of a car.",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        type: z.string().optional(),
        name: z.string().optional(),
        info: z.string().optional(),
        information: z.string().optional(),
        a: z.string().optional(),
        a0: z.string().optional(),
        m: z.string().optional(),
        p: z.number().nonnegative().optional(),
        q: z.number().nonnegative().optional(),
        u: z.enum(["pcs", "l"]).optional(),
        s: z.number().nonnegative().optional(),
        date: z.string().optional(),
        adress: z.string().optional(),
        season: z.enum(["summer", "winter", "all_season", ""]).optional(),
        archive: z.boolean().optional(),
        ...resourceArgs,
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: true },
    },
    safe(({ id, carId, ...patch }) => service.detailUpdate(id, patch, carId)),
  );

  server.registerTool(
    "mycar_detail_follow",
    {
      title: "Install, remove or archive part",
      description:
        "Appends an install or remove entry to the detail history, or toggles archive. Odometer defaults to the current one. For a stock item only archive/unarchive is allowed; install it through mycar_service_add with detailes [{d:id}].",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        action: z.enum(["install", "remove", "archive", "unarchive"]),
        date: z.string().optional().describe("YYYY-MM-DD, default today."),
        probeg: z.number().nonnegative().optional(),
        hours: z.number().nonnegative().optional(),
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: false },
    },
    safe(({ id, carId, ...input }) => service.detailFollow(id, input, carId)),
  );

  server.registerTool(
    "mycar_detail_delete",
    {
      title: "Delete part",
      description: "Deletes a detail event from a car. Requires confirm=true after explicit user confirmation; references in service events and reminders are removed.",
      inputSchema: {
        id: z.number().int(),
        carId: carIdArg,
        confirm: z.boolean().describe("Must be true; only after the user explicitly agreed to delete."),
      },
      annotations: MUTATING,
    },
    safe(({ id, carId, confirm }) => service.detailDelete(id, carId, confirm)),
  );

  // ---------------- stock ----------------

  server.registerTool(
    "mycar_stock_list",
    {
      title: "List stock items",
      description: "Lists parts stored on the shelf (not counted in car expenses until installed).",
      inputSchema: {},
      annotations: READ_ONLY,
    },
    safe(() => service.stockList()),
  );

  server.registerTool(
    "mycar_stock_add",
    {
      title: "Add stock item",
      description: "Adds a part to the stock (shelf).",
      inputSchema: { ...detailBaseArgs },
      annotations: ADDITIVE,
    },
    safe((args) => service.stockAdd(args)),
  );

  server.registerTool(
    "mycar_stock_update",
    {
      title: "Update stock item",
      description: "Partially updates a stock item.",
      inputSchema: {
        id: z.number().int(),
        type: z.string().optional(),
        name: z.string().optional(),
        info: z.string().optional(),
        information: z.string().optional(),
        a: z.string().optional(),
        a0: z.string().optional(),
        m: z.string().optional(),
        p: z.number().nonnegative().optional(),
        q: z.number().nonnegative().optional(),
        u: z.enum(["pcs", "l"]).optional(),
        s: z.number().nonnegative().optional(),
        date: z.string().optional(),
        adress: z.string().optional(),
        season: z.enum(["summer", "winter", "all_season", ""]).optional(),
        archive: z.boolean().optional(),
        ...resourceArgs,
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: true },
    },
    safe(({ id, ...patch }) => service.stockUpdate(id, patch)),
  );

  server.registerTool(
    "mycar_stock_delete",
    {
      title: "Delete stock item",
      description: "Deletes a stock item by id. Requires confirm=true after explicit user confirmation; references in service events and reminders are removed.",
      inputSchema: {
        id: z.number().int(),
        confirm: z.boolean().describe("Must be true; only after the user explicitly agreed to delete."),
      },
      annotations: MUTATING,
    },
    safe(({ id, confirm }) => service.stockDelete(id, confirm)),
  );

  // ---------------- notes ----------------

  server.registerTool(
    "mycar_notes_list",
    {
      title: "List notes",
      description: "Lists notes with optional text search and tag filter. Archived notes are hidden unless includeArchived=true.",
      inputSchema: {
        query: z.string().optional().describe("Case-insensitive search in title and text."),
        tag: z.string().optional(),
        includeArchived: z.boolean().optional(),
      },
      annotations: READ_ONLY,
    },
    safe((args) => service.notesList(args)),
  );

  server.registerTool(
    "mycar_note_save",
    {
      title: "Create or update note",
      description: "Creates a note when id is omitted, otherwise updates the existing note. A note needs a title or text.",
      inputSchema: {
        id: z.string().optional(),
        name: z.string().optional().describe("Title."),
        note: z.string().optional().describe("Text."),
        tags: z
          .array(
            z.union([
              z.string(),
              z.object({
                id: z.string().optional(),
                name: z.string(),
                car: z.union([z.number(), z.string()]).optional(),
              }),
            ]),
          )
          .optional(),
        archive: z.boolean().optional(),
      },
      annotations: { ...ADDITIVE, idempotentHint: true },
    },
    safe((args) => service.noteSave(args)),
  );

  server.registerTool(
    "mycar_note_delete",
    {
      title: "Delete note",
      description: "Deletes a note by id. Requires confirm=true after explicit user confirmation.",
      inputSchema: {
        id: z.string(),
        confirm: z.boolean().describe("Must be true; only after the user explicitly agreed to delete."),
      },
      annotations: MUTATING,
    },
    safe(({ id, confirm }) => service.noteDelete(id, confirm)),
  );

  // ---------------- settings / export ----------------

  server.registerTool(
    "mycar_settings_get",
    {
      title: "Get settings",
      description: "Returns app settings and profile summary. Tokens are never returned.",
      inputSchema: {},
      annotations: READ_ONLY,
    },
    safe(() => service.settingsGet()),
  );

  server.registerTool(
    "mycar_settings_update",
    {
      title: "Update settings",
      description:
        "Partially updates Settings.app. Flags accept booleans. Changing units/symbol affects how the app displays values; confirm with the user first.",
      inputSchema: {
        lang: z.enum(["ru", "uk", "en", "de", "bg", "by", "ro"]).optional(),
        symbol: z.string().optional().describe("Currency symbol, e.g. ₽."),
        units: z.enum(["Europe", "Asia", "UK", "US"]).optional(),
        wallet_fract: z.number().int().min(0).max(4).optional(),
        wallet_form: z.enum(["ru", "en"]).optional(),
        date_form: z.enum(["DD.MM.YYYY", "MM-DD-YYYY", "DD-MM-YYYY", "DD/MM/YYYY", "YYYY-MM-DD"]).optional(),
        price: z.boolean().optional(),
        full: z.boolean().optional(),
        expense: z.boolean().optional(),
        adress_fuel: z.boolean().optional(),
        fab: z.boolean().optional(),
        mcy: z.boolean().optional(),
        scan: z.boolean().optional(),
        fuelMarks: z.string().optional(),
        fuelMarkTrue: z.boolean().optional(),
        date_year: z.boolean().optional(),
        hideData: z.boolean().optional(),
      },
      annotations: { ...MUTATING, destructiveHint: false, idempotentHint: true },
    },
    safe((args) => service.settingsUpdate(args)),
  );

  server.registerTool(
    "mycar_export",
    {
      title: "Export account data",
      description:
        "Returns the full account data (cars, events, reminders, stock, notes, settings without OAuth tokens) and writes a backup copy to the local config directory.",
      inputSchema: {},
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    safe(() => service.exportData()),
  );

  return server;
}
