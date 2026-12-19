import { MyCarApi } from "./api.js";
import {
  BROWSER_LOGIN_DEFAULT_MS,
  buildSession,
  loginWithBrowser,
  loginWithCredentials,
  loginWithUid,
  type LoginProfile,
} from "./auth.js";
import {
  addIntervalToDate,
  computeOdometer,
  DATE_FORMATS,
  deepClean,
  DETAIL_CATEGORIES_RU,
  formatDate,
  formatDateTimeLocal,
  FUEL_TYPES,
  isRecord,
  isValidDate,
  isValidDateTime,
  LANGUAGES,
  newProbeg,
  nextTimestampId,
  normalizeDetailEntry,
  normalizeHistoryEntry,
  normalizeState,
  oldProbeg,
  sanitizeStateForExport,
  SERVICE_TYPES_RU,
  settingsAppForOutput,
  sortEvents,
  toFlag,
  toNum,
  toStr,
  TRANSMISSIONS,
  UNITS,
  validateOdometerTimeline,
  validateProbegAgainstLast,
  WALLET_FORMS,
} from "./domain.js";
import { ConflictError, MyCarError, NotAuthenticatedError, NotFoundError, ValidationError } from "./errors.js";
import { SessionStore } from "./session.js";
import type {
  CarInfo,
  CarRecord,
  CarSummary,
  DetailEntry,
  HistoryEntry,
  MyCarEvent,
  MyCarState,
  MyCarTask,
  Note,
  SettingsApp,
  StockItem,
} from "./types.js";

const DEFAULT_FUEL_MARKS: Record<string, string> = {
  gasoline: "АИ-95",
  diesel: "Дизель",
  gas: "Пропан",
  electric: "Slow",
};

export interface CarCreateInput {
  mark: string;
  model?: string;
  year?: string | number;
  fuel?: string;
  way?: "km" | "mi";
  hour?: boolean;
  ts?: string;
}

export interface CarUpdateInput {
  mark?: string;
  model?: string;
  name?: string;
  year?: string | number;
  fuel?: string;
  engine?: string;
  transmission?: string;
  volume?: string | number;
  power?: string | number;
  way?: "km" | "mi";
  hour?: boolean;
  hours?: string | number;
  probeg?: string | number;
  volume_tank?: string | number;
  volume_tank_gas?: string | number;
  oil?: boolean;
  tank?: boolean;
  gas?: boolean;
  other?: string;
  number?: string;
  sts?: string;
  vin?: string;
  other_number?: string;
  osago?: string;
  kasko?: string;
  start_probeg?: string | number;
  start_price?: string | number;
  start_date?: string;
  finish_price?: string | number;
  new_probeg?: string | number;
  old_probeg?: string | number;
  new_probeg_date?: string;
  archive?: boolean;
  photos?: string[];
  force?: boolean;
}

export interface EventAddInput {
  event: string;
  date?: string;
  probeg?: string | number;
  hours?: string | number;
  probeg_gasoline?: string | number;
  type?: string;
  mark?: string;
  volume?: string | number;
  price?: string | number;
  wallet?: string | number;
  full?: boolean;
  tank_volume?: string | number;
  tank_volume_before?: string | number;
  adblue_volume?: string | number;
  adblue_wallet?: string | number;
  balls?: string | number;
  balls_profit?: string | number;
  fuel_lost?: boolean;
  fuel_lost_oil?: boolean;
  cond?: string | number;
  speed?: string | number;
  exp?: string | number;
  name?: string;
  adress?: string;
  information?: string;
  detailes?: unknown[];
  profit?: boolean;
  walletLock?: boolean;
  force?: boolean;
}

export interface EventUpdateInput {
  date?: string;
  probeg?: string | number;
  hours?: string | number;
  probeg_gasoline?: string | number;
  type?: string;
  mark?: string;
  volume?: string | number;
  price?: string | number;
  wallet?: string | number;
  full?: boolean;
  name?: string;
  adress?: string;
  information?: string;
  detailes?: unknown[];
  profit?: boolean;
  archive?: boolean;
  force?: boolean;
  [key: string]: unknown;
}

export interface ReminderAddInput {
  event: "service" | "other";
  type?: string;
  name: string;
  wallet?: string | number;
  adress?: string;
  information?: string;
  date?: string;
  time?: string;
  probeg?: string | number;
  run?: string | number;
  task_date?: string;
  task_probeg?: string | number;
  task_hours?: string | number;
  hours?: string | number;
  run_hours?: string | number;
  probeg_gasoline?: string | number;
  probeg_gas?: string | number;
  fuel_volume?: string | number;
  tank_volume?: string | number;
  detailes?: unknown[];
}

export interface ReminderUpdateInput extends Partial<ReminderAddInput> {
  done?: boolean | string;
}

export interface ReminderCompleteInput {
  date?: string;
  probeg?: string | number;
  hours?: string | number;
}

export interface DetailAddInput {
  type: string;
  name: string;
  info?: string;
  information?: string;
  a?: string;
  a0?: string;
  m?: string;
  p?: string | number;
  q?: string | number;
  u?: "pcs" | "l";
  s?: string | number;
  date?: string;
  probegStart?: string | number;
  probeg?: string | number;
  adress?: string;
  season?: string;
  installed?: boolean;
  history?: unknown[];
  probegEnd?: string | number;
  probegEnd0?: string | number;
  hoursEnd?: string | number;
  hoursEnd0?: string | number;
  dateEnd0?: string;
  fuel_volume?: string | number;
  tank_volume?: string | number;
}

export interface DetailUpdateInput {
  type?: string;
  name?: string;
  info?: string;
  information?: string;
  a?: string;
  a0?: string;
  m?: string;
  p?: string | number;
  q?: string | number;
  u?: "pcs" | "l";
  s?: string | number;
  date?: string;
  adress?: string;
  season?: string;
  archive?: boolean;
  probegEnd?: string | number;
  probegEnd0?: string | number;
  hoursEnd?: string | number;
  hoursEnd0?: string | number;
  dateEnd0?: string;
  fuel_volume?: string | number;
  tank_volume?: string | number;
}

export interface NoteSaveInput {
  id?: string;
  name?: string;
  note?: string;
  tags?: Array<string | { id?: string; name: string; car?: number | string }>;
  archive?: boolean;
}

export interface SettingsPatch {
  lang?: string;
  symbol?: string;
  units?: string;
  wallet_fract?: string | number;
  wallet_form?: string;
  date_form?: string;
  price?: boolean;
  full?: boolean;
  expense?: boolean;
  adress_fuel?: boolean;
  fab?: boolean;
  mcy?: boolean;
  scan?: boolean;
  fuelMarks?: string;
  fuelMarkTrue?: boolean;
  date_year?: boolean;
  hideData?: boolean;
}

const ENGINE_TYPES = ["", "gasoline", "diesel", "gas", "hybrid", "electric"];
const TANK_TYPES = ["gasoline", "gas", "electric"];

function optionalString(value: unknown): string | undefined {
  return toStr(value);
}

function requirePositive(value: unknown, field: string): number {
  const n = toNum(value);
  if (n === undefined || n <= 0) throw new ValidationError(`${field} must be a positive number.`);
  return n;
}

function requireNonNegative(value: unknown, field: string): number {
  const n = toNum(value);
  if (n === undefined || n < 0) throw new ValidationError(`${field} must be a non-negative number.`);
  return n;
}

function maskUid(uid: string): string {
  if (uid.length <= 8) return "••••";
  return `${uid.slice(0, 4)}…${uid.slice(-4)}`;
}

function round2(n: number): string {
  return String(Number(n.toFixed(2)));
}

function ensureEventDate(date: string | undefined, force = false): string {
  const value = date ?? formatDateTimeLocal();
  if (!isValidDateTime(value)) throw new ValidationError(`Invalid date "${value}". Expected YYYY-MM-DDTHH:mm.`);
  if (!force && new Date(value).getTime() > Date.now() + 5 * 60_000) {
    throw new ValidationError(`Event date ${value} is in the future. Pass force=true if this is intentional.`);
  }
  return value;
}

function detailFieldsFromEntry(entry: DetailEntry): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const map = {
    n: "name",
    info: "info",
    information: "information",
    a: "a",
    a0: "a0",
    m: "m",
    p: "p",
    q: "q",
    s: "s",
    u: "u",
    type: "type",
    season: "season",
  } as const;
  for (const [from, to] of Object.entries(map) as Array<[keyof typeof map, string]>) {
    const value = entry[from];
    if (value !== undefined && value !== "") out[to] = value;
  }
  return out;
}

function applyDetailPatch(target: Record<string, unknown>, patch: DetailUpdateInput): void {
  if (patch.type !== undefined) {
    const type = patch.type.trim();
    if (!type) throw new ValidationError("type cannot be empty.");
    target.type = type === "Шины" ? "Tires" : type;
  }
  if (patch.name !== undefined) {
    if (patch.name.trim() === "") throw new ValidationError("name cannot be empty.");
    target.name = patch.name.trim();
  }
  for (const field of ["info", "information", "a", "a0", "m", "adress"] as const) {
    if (patch[field] !== undefined) target[field] = patch[field];
  }
  if (patch.date !== undefined) {
    if (!isValidDate(patch.date)) throw new ValidationError(`Invalid date "${patch.date}". Expected YYYY-MM-DD.`);
    target.date = patch.date;
  }
  if (patch.season !== undefined) {
    if (patch.season !== "" && !["summer", "winter", "all_season"].includes(patch.season)) {
      throw new ValidationError('season must be "summer", "winter" or "all_season".');
    }
    target.season = patch.season;
  }
  for (const field of ["p", "q", "s", "probegEnd", "probegEnd0", "hoursEnd", "hoursEnd0", "fuel_volume", "tank_volume"] as const) {
    if (patch[field] !== undefined) target[field] = String(requireNonNegative(patch[field], field));
  }
  if (patch.dateEnd0 !== undefined) {
    if (!isValidDate(patch.dateEnd0)) throw new ValidationError(`Invalid dateEnd0 "${patch.dateEnd0}". Expected YYYY-MM-DD.`);
    target.dateEnd0 = patch.dateEnd0;
  }
  if (patch.u !== undefined) target.u = patch.u;
  if (patch.archive !== undefined) target.archive = patch.archive;
  if (target.type === "Шины") target.type = "Tires";
  if (target.type === "Tires" && target.season === undefined) target.season = "all_season";
}

function eventSummary(event: MyCarEvent): Record<string, unknown> {
  return {
    id: event.id,
    event: event.event,
    date: event.date,
    type: event.type,
    name: event.name,
    probeg: event.probeg,
    wallet: event.wallet,
    volume: event.volume,
    price: event.price,
  };
}

function carSummary(record: CarRecord): CarSummary {
  const odo = computeOdometer(record);
  return {
    id: record.car.id,
    mark: record.car.mark,
    model: record.car.model,
    name: record.car.name,
    year: record.car.year,
    fuel: record.car.fuel,
    way: record.car.way,
    archive: Boolean(record.car.archive),
    eventsCount: record.events.length,
    tasksCount: record.tasks.length,
    lastProbeg: odo.lastProbeg,
    lastHours: odo.lastHours,
  };
}

function normalizeDateField(value: unknown, field: string, allowDateTime: boolean): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const s = String(value);
  if (allowDateTime && isValidDateTime(s)) return s;
  if (!allowDateTime && isValidDate(s)) return s;
  throw new ValidationError(`Invalid ${field} "${s}".`);
}

export class MyCarService {
  readonly api: MyCarApi;
  readonly sessions: SessionStore;
  private readonly loginBrowserImpl: typeof loginWithBrowser;
  private readonly loginCredentialsImpl: typeof loginWithCredentials;

  constructor(options: {
    api?: MyCarApi;
    sessions?: SessionStore;
    loginBrowserImpl?: typeof loginWithBrowser;
    loginCredentialsImpl?: typeof loginWithCredentials;
  } = {}) {
    this.api = options.api ?? new MyCarApi();
    this.sessions = options.sessions ?? new SessionStore();
    this.loginBrowserImpl = options.loginBrowserImpl ?? loginWithBrowser;
    this.loginCredentialsImpl = options.loginCredentialsImpl ?? loginWithCredentials;
  }

  private requireSession() {
    const session = this.sessions.load();
    if (!session) throw new NotAuthenticatedError();
    return session;
  }

  // ---------- auth ----------

  authStatus(): Record<string, unknown> {
    const session = this.sessions.load();
    if (!session) {
      return {
        authenticated: false,
        hint: "Not signed in. Call mycar_auth_login to open the browser and sign in to MyCar.Mobi.",
      };
    }
    return {
      authenticated: true,
      account: maskUid(session.uid),
      email: session.email,
      displayName: session.displayName,
      providerId: session.providerId,
      activeCarId: session.activeCarId,
      updatedAt: session.updatedAt,
      configFile: this.sessions.file,
    };
  }

  async authLogin(input: {
    method?: "browser" | "credentials" | "uid";
    uid?: string;
    email?: string;
    password?: string;
    createAccount?: boolean;
    timeoutMs?: number;
  }): Promise<Record<string, unknown>> {
    const existing = this.sessions.load();
    let profile: LoginProfile;
    let method = input.method;
    if (!method) {
      if (input.uid) method = "uid";
      else if (input.email && input.password) method = "credentials";
      else method = "browser";
    }
    if (method === "uid") {
      if (!input.uid) throw new ValidationError("uid is required for method=uid.");
      profile = loginWithUid(input.uid);
    } else if (method === "credentials") {
      if (!input.email || !input.password) throw new ValidationError("email and password are required for method=credentials.");
      profile = await this.loginCredentialsImpl(input.email, input.password, { createAccount: Boolean(input.createAccount) });
    } else {
      profile = await this.loginBrowserImpl({
        timeoutMs: input.timeoutMs ?? BROWSER_LOGIN_DEFAULT_MS,
        onProgress: (message) => process.stderr.write(`[mycar-mobi-mcp] ${message}\n`),
      });
    }
    const session = buildSession(profile, existing);
    // Verify that the uid actually resolves on the server before saving. A fresh
    // account created via signUp has no blob yet (get.php returns 0), so that
    // single case is allowed through.
    try {
      await this.api.getState(session.uid);
    } catch (error) {
      const freshAccount = method === "credentials" && Boolean(input.createAccount) && error instanceof NotFoundError;
      if (!freshAccount) throw error;
      // A freshly created Firebase account has no blob yet; create a minimal one
      // so the session is immediately usable by the data tools.
      const now = Date.now();
      await this.api.saveState(session.uid, {
        CarsData: [],
        Settings: {
          app: {
            lang: "ru",
            symbol: "₽",
            units: "Europe",
            wallet_fract: "2",
            wallet_form: "ru",
            date_form: "DD.MM.YYYY",
            price: ["on"],
            full: [],
            expense: [],
            adress_fuel: [],
            fab: [],
            mcy: [],
            scan: [],
            fuelMarks: "",
            fuelMarkTrue: [],
            date_year: [],
            hideData: false,
          },
          user: {
            uid: session.uid,
            email: session.email,
            displayName: session.displayName,
            providerId: session.providerId,
          },
        },
        Notes: [],
        Stock: [],
        date: String(now),
      });
    }
    this.sessions.save(session);
    return {
      authenticated: true,
      account: maskUid(session.uid),
      email: session.email,
      displayName: session.displayName,
      providerId: session.providerId,
      message: "Signed in to MyCar.Mobi. Session stored locally.",
    };
  }

  authLogout(): Record<string, unknown> {
    this.sessions.clear();
    return { authenticated: false, message: "Signed out; local session removed." };
  }

  async authMe(): Promise<Record<string, unknown>> {
    const session = this.requireSession();
    const state = await this.api.getState(session.uid);
    const user = state.Settings.user;
    return {
      account: maskUid(session.uid),
      email: user?.email ?? session.email,
      displayName: user?.displayName ?? session.displayName,
      providerId: user?.providerId ?? session.providerId,
      carsCount: state.CarsData.length,
      activeCarsCount: state.CarsData.filter((record) => !record.car.archive).length,
      settings: settingsAppForOutput(state),
    };
  }

  // ---------- state mutation ----------

  private async mutate<T>(mutator: (state: MyCarState) => T, attempts = 3): Promise<T> {
    const session = this.requireSession();
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const state = await this.api.getState(session.uid);
      const beforeDate = state.date;
      const result = mutator(state);
      if (beforeDate) {
        const serverDate = await this.api.getDate(session.uid);
        if (serverDate !== beforeDate) {
          lastError = new ConflictError("MyCar data changed on another device while saving. Retrying with fresh state.");
          continue;
        }
      }
      await this.api.saveState(session.uid, state);
      return result;
    }
    throw lastError instanceof Error ? lastError : new ConflictError("Could not save MyCar state after several attempts.");
  }

  private async read<T>(reader: (state: MyCarState, session: ReturnType<SessionStore["load"]> & object) => T): Promise<T> {
    const session = this.requireSession();
    const state = await this.api.getState(session.uid);
    return reader(state, session);
  }

  private resolveCarIndex(state: MyCarState, session: { activeCarId?: number }, carId?: number): number {
    if (carId !== undefined) {
      const index = state.CarsData.findIndex((record) => record.car.id === carId);
      if (index < 0) throw new NotFoundError(`Car with id ${carId} was not found.`);
      return index;
    }
    if (session.activeCarId !== undefined) {
      const index = state.CarsData.findIndex((record) => record.car.id === session.activeCarId);
      if (index >= 0) return index;
    }
    const active = state.CarsData.filter((record) => !record.car.archive);
    if (active.length === 1) return state.CarsData.indexOf(active[0]);
    if (active.length === 0) throw new NotFoundError("No active cars. Create a car with mycar_car_create or unarchive one.");
    throw new ValidationError("Multiple cars found. Pass carId or call mycar_car_select to choose the active car.");
  }

  // ---------- cars ----------

  async carsList(includeArchived = true): Promise<Record<string, unknown>> {
    return this.read((state, session) => {
      const active = state.CarsData.filter((record) => !record.car.archive);
      const selected = session?.activeCarId;
      const autoId = selected === undefined && active.length === 1 ? active[0].car.id : undefined;
      const cars = state.CarsData.filter((record) => includeArchived || !record.car.archive).map((record) => ({
        ...carSummary(record),
        active: selected !== undefined ? record.car.id === selected : record.car.id === autoId,
      }));
      return {
        cars,
        activeCarId: selected ?? null,
        ambiguous: selected === undefined && active.length > 1,
      };
    });
  }

  async carGet(carId?: number): Promise<Record<string, unknown>> {
    return this.read((state, session) => {
      const index = this.resolveCarIndex(state, session ?? {}, carId);
      const record = state.CarsData[index];
      const odo = computeOdometer(record);
      return {
        car: record.car,
        odometer: odo,
        eventsCount: record.events.length,
        tasksCount: record.tasks.length,
        events: sortEvents(record.events),
        tasks: record.tasks,
      };
    });
  }

  async carSelect(carId: number): Promise<Record<string, unknown>> {
    const session = this.requireSession();
    const state = await this.api.getState(session.uid);
    const index = state.CarsData.findIndex((record) => record.car.id === carId);
    if (index < 0) throw new NotFoundError(`Car with id ${carId} was not found.`);
    this.sessions.update({ activeCarId: carId });
    return { activeCarId: carId, car: carSummary(state.CarsData[index]) };
  }

  async carCreate(input: CarCreateInput): Promise<Record<string, unknown>> {
    const mark = (input.mark ?? "").trim();
    if (!mark) throw new ValidationError("mark is required.");
    if (input.fuel && !FUEL_TYPES.includes(input.fuel as (typeof FUEL_TYPES)[number])) {
      throw new ValidationError(`fuel must be one of: ${FUEL_TYPES.join(", ")}.`);
    }
    if (input.way && input.way !== "km" && input.way !== "mi") throw new ValidationError('way must be "km" or "mi".');
    if (input.ts && input.ts !== "auto" && input.ts !== "moto") throw new ValidationError('ts must be "auto" or "moto".');

    const result = await this.mutate((state) => {
      const units = state.Settings.app.units;
      const way = input.way ?? (units === "US" || units === "UK" ? "mi" : "km");
      const id = nextTimestampId(state.CarsData.map((record) => ({ id: record.car.id })));
      const car: CarInfo = deepClean({
        mark,
        ...(input.model ? { model: input.model } : {}),
        ...(input.year !== undefined ? { year: String(input.year) } : {}),
        fuel: input.fuel ?? "gasoline",
        way,
        hour: input.hour ? ["on"] : [],
        ts: input.ts ?? "auto",
        id,
      }) as CarInfo;
      const record: CarRecord = { car, events: [], tasks: [] };
      state.CarsData.unshift(record);
      return { car, summary: carSummary(record) };
    });
    this.sessions.update({ activeCarId: (result.car as CarInfo).id });
    return { created: true, ...result };
  }

  async carUpdate(input: CarUpdateInput, carId?: number): Promise<Record<string, unknown>> {
    if (input.mark !== undefined && input.mark.trim() === "") throw new ValidationError("mark cannot be empty.");
    if (input.fuel !== undefined && !FUEL_TYPES.includes(input.fuel as (typeof FUEL_TYPES)[number])) {
      throw new ValidationError(`fuel must be one of: ${FUEL_TYPES.join(", ")}.`);
    }
    if (input.way !== undefined && input.way !== "km" && input.way !== "mi") throw new ValidationError('way must be "km" or "mi".');
    if (input.engine !== undefined && !ENGINE_TYPES.includes(input.engine)) {
      throw new ValidationError(`engine must be one of: ${ENGINE_TYPES.filter(Boolean).join(", ")}.`);
    }
    if (input.transmission !== undefined && !TRANSMISSIONS.includes(input.transmission as (typeof TRANSMISSIONS)[number])) {
      throw new ValidationError(`transmission must be one of: ${TRANSMISSIONS.filter(Boolean).join(", ")}.`);
    }

    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const car = record.car;
      const odoBefore = computeOdometer(record);
      const createdEvents: MyCarEvent[] = [];
      const patch: Record<string, unknown> = {};

      const stringFields: Array<keyof CarUpdateInput> = [
        "mark",
        "model",
        "name",
        "year",
        "engine",
        "transmission",
        "volume",
        "power",
        "volume_tank",
        "volume_tank_gas",
        "other",
        "number",
        "sts",
        "vin",
        "other_number",
        "osago",
        "kasko",
        "start_probeg",
        "start_price",
        "start_date",
        "finish_price",
        "new_probeg",
        "old_probeg",
        "new_probeg_date",
      ];
      for (const field of stringFields) {
        const value = input[field];
        if (value !== undefined && value !== null && value !== "") patch[field] = String(value);
      }
      if (input.fuel !== undefined) patch.fuel = input.fuel;
      if (input.way !== undefined) patch.way = input.way;
      if (input.hour !== undefined) patch.hour = input.hour ? ["on"] : [];
      if (input.oil !== undefined) patch.oil = input.oil ? ["on"] : [];
      if (input.tank !== undefined) patch.tank = input.tank ? ["on"] : [];
      if (input.gas !== undefined) patch.gas = input.gas ? ["on"] : [];
      if (input.archive !== undefined) patch.archive = input.archive;
      if (input.photos !== undefined) patch.photos = input.photos;

      if (input.start_date !== undefined && input.start_date !== "" && !isValidDate(input.start_date)) {
        throw new ValidationError(`Invalid start_date "${input.start_date}". Expected YYYY-MM-DD.`);
      }
      if (input.new_probeg_date !== undefined && input.new_probeg_date !== "" && !isValidDateTime(input.new_probeg_date) && !isValidDate(input.new_probeg_date)) {
        throw new ValidationError(`Invalid new_probeg_date "${input.new_probeg_date}".`);
      }

      if (input.probeg !== undefined) {
        const probeg = requireNonNegative(input.probeg, "probeg");
        validateProbegAgainstLast(odoBefore.lastProbeg, probeg, Boolean(input.force));
        patch.probeg = String(probeg);
        if (odoBefore.lastProbeg === null || probeg > odoBefore.lastProbeg) {
          const event: MyCarEvent = deepClean({
            id: nextTimestampId(record.events),
            event: "probeg",
            date: formatDateTimeLocal(),
            probeg: String(probeg),
          }) as MyCarEvent;
          record.events.push(event);
          createdEvents.push(event);
        }
      }
      if (input.hours !== undefined) {
        const hours = requireNonNegative(input.hours, "hours");
        if (odoBefore.lastHours !== null && hours < odoBefore.lastHours && !input.force) {
          throw new ValidationError(
            `Engine hours ${hours} are lower than the current ${odoBefore.lastHours}. Check the value or pass force=true.`,
          );
        }
        if (odoBefore.lastHours === null || hours > odoBefore.lastHours) {
          const event: MyCarEvent = deepClean({
            id: nextTimestampId(record.events),
            event: "probeg",
            date: formatDateTimeLocal(),
            hours: String(hours),
          }) as MyCarEvent;
          record.events.push(event);
          createdEvents.push(event);
        }
        patch.hours = String(hours);
      }

      Object.assign(car, patch);
      record.car = deepClean(car);
      if (createdEvents.length > 0) record.events = sortEvents(record.events);
      return {
        updated: true,
        car: record.car,
        odometer: computeOdometer(record),
        createdEvents: createdEvents.map(eventSummary),
      };
    });
  }

  async carArchive(carId: number, archive = true): Promise<Record<string, unknown>> {
    const session = this.requireSession();
    const result = await this.mutate((state) => {
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      record.car.archive = archive;
      return { car: carSummary(record) };
    });
    if (archive && session.activeCarId === carId) {
      const state = await this.api.getState(session.uid);
      const next = state.CarsData.find((record) => !record.car.archive);
      this.sessions.update({ activeCarId: next?.car.id });
    }
    return { archived: archive, ...result };
  }

  async carDelete(carId: number, confirm: boolean): Promise<Record<string, unknown>> {
    if (confirm !== true) {
      throw new ValidationError("Deleting a car is irreversible. Pass confirm=true after explicit user confirmation.");
    }
    const session = this.requireSession();
    const result = await this.mutate((state) => {
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const backupPath = this.sessions.writeBackup(sanitizeStateForExport(state), "delete-car");
      const summary = carSummary(record);
      state.CarsData.splice(index, 1);
      return { deleted: summary, backupPath };
    });
    if (session.activeCarId === carId) {
      const state = await this.api.getState(session.uid);
      const next = state.CarsData.find((record) => !record.car.archive) ?? state.CarsData[0];
      this.sessions.update({ activeCarId: next?.car.id });
    }
    return { deleted: true, car: result.deleted, backupPath: result.backupPath };
  }

  // ---------- events ----------

  async eventsList(carId?: number, filter: { event?: string; limit?: number; offset?: number } = {}): Promise<Record<string, unknown>> {
    return this.read((state, session) => {
      const index = this.resolveCarIndex(state, session ?? {}, carId);
      const record = state.CarsData[index];
      let events = sortEvents(record.events);
      if (filter.event) events = events.filter((event) => event.event === filter.event);
      const total = events.length;
      const offset = Math.max(0, filter.offset ?? 0);
      const limit = Math.min(Math.max(1, filter.limit ?? 50), 500);
      return {
        carId: record.car.id,
        total,
        offset,
        limit,
        events: events.slice(offset, offset + limit),
      };
    });
  }

  async eventGet(id: number, carId?: number): Promise<Record<string, unknown>> {
    return this.read((state, session) => {
      const index = this.resolveCarIndex(state, session ?? {}, carId);
      const record = state.CarsData[index];
      const event = record.events.find((item) => item.id === id);
      if (!event) throw new NotFoundError(`Event with id ${id} was not found.`);
      return { carId: record.car.id, event };
    });
  }

  private buildEvent(record: CarRecord, input: EventAddInput, reservedIds: Array<{ id?: number | string }> = []): MyCarEvent {
    const event = input.event;
    const date = ensureEventDate(input.date, Boolean(input.force));
    const odo = computeOdometer(record);
    const probegNum = input.probeg !== undefined && input.probeg !== "" ? requireNonNegative(input.probeg, "probeg") : undefined;
    const hoursNum = input.hours !== undefined && input.hours !== "" ? requireNonNegative(input.hours, "hours") : undefined;

    const base: Record<string, unknown> = {
      id: nextTimestampId([...record.events, ...reservedIds]),
      event,
      date,
      photos: [],
      photosLink: [],
      position: [],
    };

    if (probegNum !== undefined) {
      validateProbegAgainstLast(odo.lastProbeg, probegNum, Boolean(input.force));
      base.probeg = String(probegNum);
    }
    if (hoursNum !== undefined) base.hours = String(hoursNum);
    if (input.probeg_gasoline !== undefined && input.probeg_gasoline !== "") {
      base.probeg_gasoline = String(requireNonNegative(input.probeg_gasoline, "probeg_gasoline"));
    }
    if (input.adress) base.adress = input.adress;
    if (input.information) base.information = input.information;

    if (event === "fuel" || event === "oil") {
      const fuelType = event === "oil" ? "oil" : (input.type ?? "gasoline");
      if (event === "oil") {
        if (!record.car.oil || !record.car.oil.includes("on")) {
          throw new ValidationError("Oil tracking is disabled for this car. Enable it with mycar_car_update {oil:true} first.");
        }
      } else if (!["gasoline", "diesel", "gas", "electric"].includes(fuelType)) {
        throw new ValidationError('type for fuel must be one of: gasoline, diesel, gas, electric.');
      }
      if (probegNum === undefined && hoursNum === undefined) {
        throw new ValidationError("Fuel/oil event requires probeg or hours.");
      }
      let volume = input.volume !== undefined && input.volume !== "" ? requirePositive(input.volume, "volume") : undefined;
      let price = input.price !== undefined && input.price !== "" ? requireNonNegative(input.price, "price") : undefined;
      const wallet = input.wallet !== undefined && input.wallet !== "" ? requireNonNegative(input.wallet, "wallet") : undefined;
      if (price === undefined && wallet === undefined) throw new ValidationError("Either price or wallet is required for fuel/oil.");
      if (volume === undefined) {
        if (price !== undefined && price > 0 && wallet !== undefined) {
          volume = Number((wallet / price).toFixed(2));
          if (volume <= 0) throw new ValidationError("wallet / price must give a positive volume.");
        } else {
          throw new ValidationError("volume is required for fuel/oil (or provide both price and wallet).");
        }
      }
      let finalWallet = wallet;
      let finalPrice = price;
      if (finalWallet === undefined && finalPrice !== undefined) finalWallet = Number(round2(finalPrice * volume));
      if (finalPrice === undefined && finalWallet !== undefined) finalPrice = Number((finalWallet / volume).toFixed(2));
      if (wallet !== undefined && price !== undefined) {
        const expected = price * volume;
        if (Math.abs(expected - wallet) > Math.max(1, wallet * 0.02)) {
          throw new ValidationError(`wallet ${wallet} does not match price*volume (${round2(expected)}). Fix the values or omit one of them.`);
        }
      }
      base.type = fuelType;
      base.mark = event === "oil" ? "" : (input.mark ?? DEFAULT_FUEL_MARKS[fuelType] ?? "");
      base.volume = String(volume);
      base.price = String(finalPrice ?? 0);
      base.wallet = String(finalWallet ?? 0);
      base.full = input.full ? ["on"] : [];
      base.tank_volume = optionalString(input.tank_volume) ?? "";
      base.tank_volume_before = optionalString(input.tank_volume_before) ?? "";
      base.adblue_volume = optionalString(input.adblue_volume) ?? "";
      base.adblue_wallet = optionalString(input.adblue_wallet) ?? "";
      base.balls = optionalString(input.balls) ?? "";
      base.balls_profit = optionalString(input.balls_profit) ?? "";
      base.cond = optionalString(input.cond) ?? "";
      base.speed = optionalString(input.speed) ?? "";
      base.exp = optionalString(input.exp) ?? "";
      base.fuel_lost = input.fuel_lost ? ["on"] : [];
      base.fuel_lost_oil = input.fuel_lost_oil ? ["on"] : [];
    } else if (event === "probeg") {
      if (probegNum === undefined) throw new ValidationError("probeg is required for probeg event.");
    } else if (event === "tank") {
      const tankType = input.type ?? "gasoline";
      if (!TANK_TYPES.includes(tankType)) throw new ValidationError('type for tank must be one of: gasoline, gas, electric.');
      if (probegNum === undefined && hoursNum === undefined) throw new ValidationError("tank event requires probeg or hours.");
      base.type = tankType;
    } else if (event === "service") {
      const type = (input.type ?? "").trim();
      if (!type) throw new ValidationError("type is required for service event.");
      const detailes = Array.isArray(input.detailes) ? input.detailes.map(normalizeDetailEntry) : [];
      let wallet = input.wallet !== undefined && input.wallet !== "" ? requireNonNegative(input.wallet, "wallet") : undefined;
      if (wallet === undefined && detailes.length > 0) {
        const sum = detailes.reduce((acc, entry) => {
          const direct = toNum(entry.s);
          if (direct !== undefined) return acc + direct;
          const p = toNum(entry.p);
          const q = toNum(entry.q);
          if (entry.e === "work") return acc + (p ?? 0);
          return acc + (p !== undefined && q !== undefined ? p * q : p ?? 0);
        }, 0);
        if (sum > 0) wallet = sum;
      }
      base.type = type;
      if (input.name) base.name = input.name;
      if (wallet !== undefined) base.wallet = String(wallet);
      base.detailes = detailes;
      if (input.walletLock) base.walletLock = 1;
    } else if (event === "other") {
      const name = (input.name ?? "").trim();
      if (!name) throw new ValidationError("name is required for other event.");
      const wallet = input.wallet !== undefined && input.wallet !== "" ? requireNonNegative(input.wallet, "wallet") : undefined;
      if (wallet === undefined) throw new ValidationError("wallet is required for other event.");
      base.name = name;
      base.wallet = String(wallet);
      base.profit = input.profit ? "true" : false;
    } else {
      throw new ValidationError(`Unsupported event type "${event}". Use one of: probeg, fuel, oil, service, other, tank.`);
    }

    return deepClean(base) as MyCarEvent;
  }

  /** Remove references to a deleted detail/stock id from all service events and reminders. */
  private cleanupDetailReferences(state: MyCarState, id: number): void {
    const keep = (entry: DetailEntry) => toNum(entry.f) !== id && toNum(entry.f2) !== id && toNum(entry.d) !== id;
    for (const record of state.CarsData) {
      for (const event of record.events) {
        if (Array.isArray(event.detailes)) event.detailes = event.detailes.filter(keep);
      }
      for (const task of record.tasks) {
        if (Array.isArray(task.detailes)) task.detailes = task.detailes.filter(keep);
      }
    }
  }

  /**
   * Mirror the web client's addDetail(service): entries with `f` create a new
   * detail event, entries with `d` consume a stock item and create a detail
   * event with the same id, entries with `f2` must reference an installed detail.
   */
  private materializeServiceDetails(
    state: MyCarState,
    record: CarRecord,
    event: MyCarEvent,
    previousDetailes?: DetailEntry[],
  ): void {
    if (event.event !== "service" || !Array.isArray(event.detailes) || event.detailes.length === 0) return;
    const dateOnly = (event.date ?? formatDate()).slice(0, 10);
    const serviceProbeg = toNum(event.probeg);
    const isUpdate = previousDetailes !== undefined;
    const refKeys = (entry: DetailEntry): string[] => {
      const keys: string[] = [];
      const d = toNum(entry.d);
      const f = toNum(entry.f);
      const f2 = toNum(entry.f2);
      if (d !== undefined) keys.push(`d:${d}`);
      if (f !== undefined) keys.push(`f:${f}`);
      if (f2 !== undefined) keys.push(`f2:${f2}`);
      return keys;
    };
    const previousRefs = new Set((previousDetailes ?? []).flatMap(refKeys));
    for (const entry of event.detailes) {
      // On update only entries with new f/d/f2 references are materialized; an
      // unrelated edit of the service must not re-install or re-consume parts.
      if (isUpdate && refKeys(entry).some((key) => previousRefs.has(key))) continue;
      const d = toNum(entry.d);
      const f = toNum(entry.f);
      const f2 = toNum(entry.f2);
      const detailId = d ?? f;
      if (detailId !== undefined) {
        if (detailId === event.id) throw new ValidationError(`Detail id ${detailId} conflicts with the service event id.`);
        const existing = record.events.find((item) => item.event === "detail" && item.id === detailId);
        const idInEventsOrTasks = state.CarsData.some((rec) =>
          rec.events.some((item) => item.id === detailId && item !== event) ||
          rec.tasks.some((item) => Number(item.id) === detailId),
        );
        if (!existing && idInEventsOrTasks) {
          throw new ValidationError(`Detail id ${detailId} is already used by another event or reminder.`);
        }
        let source: Record<string, unknown> = {};
        if (d !== undefined) {
          const stockIndex = state.Stock.findIndex((item) => Number(item.id) === d);
          if (stockIndex >= 0) {
            if (idInEventsOrTasks) throw new ValidationError(`Stock id ${d} conflicts with an existing event or reminder id.`);
            source = { ...state.Stock[stockIndex] };
            delete source.car;
            delete source.archive;
            state.Stock.splice(stockIndex, 1);
          } else if (!existing) {
            throw new ValidationError(`Stock item with id ${d} was not found.`);
          }
        } else if (!existing && state.Stock.some((item) => Number(item.id) === detailId)) {
          throw new ValidationError(`Detail id ${detailId} is already used by a stock item.`);
        }
        const fromEntry = detailFieldsFromEntry(entry);
        const installEntry: HistoryEntry = {
          event: "install",
          date: dateOnly,
          ...(serviceProbeg !== undefined ? { probeg: String(serviceProbeg) } : {}),
        };
        if (existing) {
          if (!isUpdate) {
            const history = Array.isArray(existing.history) ? existing.history : [];
            if (history.length === 0 || history[history.length - 1].event !== "install") {
              existing.history = [...history, installEntry];
            }
          }
        } else {
          const rawType = String(fromEntry.type ?? source.type ?? "Другое");
          const type = rawType === "Шины" ? "Tires" : rawType;
          const rawSeason = fromEntry.season ?? source.season;
          const season = type === "Tires" ? (["summer", "winter", "all_season"].includes(String(rawSeason)) ? rawSeason : "all_season") : rawSeason;
          const detail: MyCarEvent = deepClean({
            ...source,
            ...fromEntry,
            id: detailId,
            event: "detail",
            type,
            name: String(fromEntry.name ?? source.name ?? "Деталь"),
            date: String(source.date ?? dateOnly),
            ...(season !== undefined && season !== "" && season !== "false" ? { season } : {}),
            history: [installEntry],
            photos: [],
            photosLink: [],
            position: [],
          }) as unknown as MyCarEvent;
          record.events.push(detail);
        }
      }
      if (f2 !== undefined) {
        const exists = record.events.some((item) => item.event === "detail" && item.id === f2);
        if (!exists) throw new ValidationError(`Referenced installed detail with id ${f2} was not found.`);
      }
    }
  }

  /** For reminders: stock and already-installed references must exist. */
  private validateReminderReferences(state: MyCarState, record: CarRecord, detailes: DetailEntry[]): void {
    for (const entry of detailes) {
      const d = toNum(entry.d);
      const f2 = toNum(entry.f2);
      if (d !== undefined) {
        const inStock = state.Stock.some((item) => Number(item.id) === d);
        const installed = record.events.some((item) => item.event === "detail" && item.id === d);
        if (!inStock && !installed) throw new ValidationError(`Stock item with id ${d} was not found.`);
      }
      if (f2 !== undefined && !record.events.some((item) => item.event === "detail" && item.id === f2)) {
        throw new ValidationError(`Referenced installed detail with id ${f2} was not found.`);
      }
    }
  }

  async eventAdd(input: EventAddInput, carId?: number): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const event = this.buildEvent(record, input, state.Stock);
      if (event.event !== "detail" && event.date && isValidDateTime(event.date)) {
        validateOdometerTimeline(record.events, event, Boolean(input.force));
      }
      record.events.push(event);
      if (event.event === "service") this.materializeServiceDetails(state, record, event);
      record.events = sortEvents(record.events);
      return {
        added: true,
        carId: record.car.id,
        event,
        odometer: computeOdometer(record),
      };
    });
  }

  async eventUpdate(id: number, patch: EventUpdateInput, carId?: number): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const existingIndex = record.events.findIndex((item) => item.id === id);
      if (existingIndex < 0) throw new NotFoundError(`Event with id ${id} was not found.`);
      const existing = record.events[existingIndex];
      const previousDetailes = Array.isArray(existing.detailes) ? existing.detailes : undefined;
      const updated: MyCarEvent = { ...existing };

      if (patch.date !== undefined) {
        if (existing.event === "detail" && isValidDate(patch.date)) updated.date = patch.date;
        else updated.date = ensureEventDate(patch.date, Boolean(patch.force));
      }
      if (patch.probeg !== undefined) {
        const probeg = requireNonNegative(patch.probeg, "probeg");
        validateProbegAgainstLast(computeOdometer(record, id).lastProbeg, probeg, Boolean(patch.force));
        updated.probeg = String(probeg);
      }
      if (patch.hours !== undefined) updated.hours = String(requireNonNegative(patch.hours, "hours"));
      if (patch.probeg_gasoline !== undefined) updated.probeg_gasoline = String(requireNonNegative(patch.probeg_gasoline, "probeg_gasoline"));
      if (patch.type !== undefined) updated.type = patch.type;
      if (patch.mark !== undefined) updated.mark = patch.mark;
      if (patch.volume !== undefined) updated.volume = String(requirePositive(patch.volume, "volume"));
      if (patch.price !== undefined) updated.price = String(requireNonNegative(patch.price, "price"));
      if (patch.wallet !== undefined) updated.wallet = String(requireNonNegative(patch.wallet, "wallet"));
      if (patch.full !== undefined) updated.full = patch.full ? ["on"] : [];
      if (patch.name !== undefined) {
        if (patch.name.trim() === "") throw new ValidationError("name cannot be empty.");
        updated.name = patch.name;
      }
      if (patch.adress !== undefined) updated.adress = patch.adress;
      if (patch.information !== undefined) updated.information = patch.information;
      if (patch.detailes !== undefined) {
        if (existing.event !== "service") throw new ValidationError("detailes are only supported for service events.");
        updated.detailes = Array.isArray(patch.detailes) ? patch.detailes.map(normalizeDetailEntry) : [];
      }
      if (patch.profit !== undefined) updated.profit = patch.profit ? "true" : false;
      if (patch.archive !== undefined) updated.archive = patch.archive;
      for (const field of ["tank_volume", "tank_volume_before", "adblue_volume", "adblue_wallet", "balls", "balls_profit", "cond", "speed", "exp"] as const) {
        if (patch[field] !== undefined) updated[field] = patch[field];
      }
      if (patch.fuel_lost !== undefined) updated.fuel_lost = patch.fuel_lost ? ["on"] : [];
      if (patch.fuel_lost_oil !== undefined) updated.fuel_lost_oil = patch.fuel_lost_oil ? ["on"] : [];
      if (existing.event === "other" && patch.profit === undefined && updated.profit === undefined) updated.profit = false;
      if (existing.event === "service" && (!updated.type || String(updated.type).trim() === "")) {
        throw new ValidationError("service event type cannot be empty.");
      }
      if (existing.event === "other" && (!updated.name || String(updated.name).trim() === "")) {
        throw new ValidationError("other event name cannot be empty.");
      }
      if (existing.event === "fuel" || existing.event === "oil") {
        const allowedTypes = existing.event === "oil" ? ["oil"] : ["gasoline", "diesel", "gas", "electric"];
        if (!allowedTypes.includes(String(updated.type ?? ""))) {
          throw new ValidationError(`type for ${existing.event} must be one of: ${allowedTypes.join(", ")}.`);
        }
        const volume = toNum(updated.volume);
        if (volume === undefined || volume <= 0) throw new ValidationError("volume must be a positive number.");
        const price = toNum(updated.price);
        const wallet = toNum(updated.wallet);
        const pricePatched = patch.price !== undefined;
        const walletPatched = patch.wallet !== undefined;
        if (pricePatched && walletPatched) {
          const expected = (price as number) * volume;
          if (Math.abs(expected - (wallet as number)) > Math.max(1, (wallet as number) * 0.02)) {
            throw new ValidationError(
              `wallet ${wallet} does not match price*volume (${round2(expected)}). Fix the values or omit one of them.`,
            );
          }
        } else if (walletPatched) {
          updated.price = String(Number(((wallet as number) / volume).toFixed(2)));
        } else if (pricePatched) {
          updated.wallet = round2((price as number) * volume);
        } else if (patch.volume !== undefined) {
          if (price !== undefined) updated.wallet = round2(price * volume);
          else if (wallet !== undefined) updated.price = String(Number((wallet / volume).toFixed(2)));
        }
      } else if (existing.event === "tank" && !TANK_TYPES.includes(String(updated.type ?? ""))) {
        throw new ValidationError(`type for tank must be one of: ${TANK_TYPES.join(", ")}.`);
      }
      if (existing.event !== "detail" && updated.date && isValidDateTime(updated.date)) {
        validateOdometerTimeline(record.events, { ...updated, id: existing.id }, Boolean(patch.force));
      }
      record.events[existingIndex] = deepClean(updated) as MyCarEvent;
      if (existing.event === "service") {
        this.materializeServiceDetails(state, record, record.events[existingIndex], previousDetailes);
      }
      record.events = sortEvents(record.events);
      return { updated: true, carId: record.car.id, event: record.events.find((item) => item.id === id), odometer: computeOdometer(record) };
    });
  }

  async eventDelete(id: number, carId?: number, confirm = false): Promise<Record<string, unknown>> {
    if (confirm !== true) {
      throw new ValidationError("Deleting an event is irreversible. Pass confirm=true after explicit user confirmation.");
    }
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const eventIndex = record.events.findIndex((item) => item.id === id);
      if (eventIndex < 0) throw new NotFoundError(`Event with id ${id} was not found.`);
      const [removed] = record.events.splice(eventIndex, 1);
      if (removed.event === "detail") this.cleanupDetailReferences(state, id);
      return { deleted: true, carId: record.car.id, event: eventSummary(removed), odometer: computeOdometer(record) };
    });
  }

  // ---------- reminders ----------

  async remindersList(carId?: number, includeDone = true): Promise<Record<string, unknown>> {
    return this.read((state, session) => {
      const index = this.resolveCarIndex(state, session ?? {}, carId);
      const record = state.CarsData[index];
      const tasks = includeDone ? record.tasks : record.tasks.filter((task) => !task.done);
      return { carId: record.car.id, total: tasks.length, reminders: tasks };
    });
  }

  private validateInterval(time: string): string {
    if (!/^[1-9]\d*(year|month|week|day)$/.test(time)) {
      throw new ValidationError(`Invalid repeat time "${time}". Use e.g. 1year, 6month, 2week, 30day.`);
    }
    return time;
  }

  private buildReminder(record: CarRecord, input: ReminderAddInput, reservedIds: Array<{ id?: number | string }> = []): MyCarTask {
    if (input.event !== "service" && input.event !== "other") {
      throw new ValidationError('Reminder event must be "service" or "other".');
    }
    const name = (input.name ?? "").trim();
    if (!name) throw new ValidationError("name is required for a reminder.");
    const odo = computeOdometer(record);
    const task: Record<string, unknown> = {
      id: nextTimestampId([...record.tasks, ...record.events, ...reservedIds]),
      event: input.event,
      name,
      done: false,
      photos: [],
      photosLink: [],
      position: [],
    };
    if (input.event === "service") {
      const type = (input.type ?? "").trim();
      if (!type) throw new ValidationError("type is required for a service reminder.");
      task.type = type;
      task.detailes = Array.isArray(input.detailes) ? input.detailes.map(normalizeDetailEntry) : [];
    } else if (input.type) {
      task.type = input.type;
    }
    if (input.wallet !== undefined && input.wallet !== "") task.wallet = String(requireNonNegative(input.wallet, "wallet"));
    if (input.adress) task.adress = input.adress;
    if (input.information) task.information = input.information;

    if (input.date !== undefined && input.date !== "") {
      if (!isValidDateTime(input.date)) throw new ValidationError(`Invalid reminder date "${input.date}". Expected YYYY-MM-DDTHH:mm.`);
      task.date = input.date;
    }
    if (input.time !== undefined && input.time !== "") task.time = this.validateInterval(input.time);
    const taskDate = input.task_date ?? formatDate();
    if (!isValidDate(taskDate)) throw new ValidationError(`Invalid task_date "${taskDate}". Expected YYYY-MM-DD.`);
    task.task_date = taskDate;
    const taskProbeg = input.task_probeg !== undefined ? requireNonNegative(input.task_probeg, "task_probeg") : odo.lastProbeg ?? undefined;
    if (taskProbeg !== undefined) task.task_probeg = String(taskProbeg);

    const runNum = input.run !== undefined && input.run !== "" ? requireNonNegative(input.run, "run") : undefined;
    const probegNum = input.probeg !== undefined && input.probeg !== "" ? requireNonNegative(input.probeg, "probeg") : undefined;
    if (runNum !== undefined && runNum > 0) {
      if (taskProbeg === undefined) throw new ValidationError("task_probeg is required when run is set.");
      task.run = String(runNum);
      task.probeg = String(taskProbeg + runNum);
    } else if (probegNum !== undefined) {
      if (taskProbeg !== undefined && probegNum < taskProbeg) throw new ValidationError("probeg must be >= task_probeg.");
      task.probeg = String(probegNum);
      if (taskProbeg !== undefined && probegNum > taskProbeg) task.run = String(probegNum - taskProbeg);
    }

    if (input.task_hours !== undefined) task.task_hours = String(requireNonNegative(input.task_hours, "task_hours"));
    if (input.hours !== undefined) task.hours = String(requireNonNegative(input.hours, "hours"));
    if (input.run_hours !== undefined) {
      const runHours = requireNonNegative(input.run_hours, "run_hours");
      if (runHours > 0) {
        task.run_hours = String(runHours);
        const baseHours = input.task_hours !== undefined ? requireNonNegative(input.task_hours, "task_hours") : odo.lastHours ?? 0;
        task.hours = String(baseHours + runHours);
      }
    }
    for (const field of ["probeg_gasoline", "probeg_gas", "fuel_volume", "tank_volume"] as const) {
      if (input[field] !== undefined && input[field] !== "") task[field] = String(requireNonNegative(input[field], field));
    }
    const hasTrigger =
      Boolean(task.date) ||
      (toNum(task.probeg) ?? 0) > 0 ||
      (toNum(task.run) ?? 0) > 0 ||
      (toNum(task.run_hours) ?? 0) > 0 ||
      (toNum(task.fuel_volume) ?? 0) > 0 ||
      (toNum(task.tank_volume) ?? 0) > 0 ||
      (toNum(task.probeg_gasoline) ?? 0) > 0 ||
      (toNum(task.probeg_gas) ?? 0) > 0;
    if (!hasTrigger) {
      throw new ValidationError(
        "A reminder needs at least one positive trigger: date, probeg/run, run_hours, fuel_volume, tank_volume, probeg_gasoline or probeg_gas.",
      );
    }
    return deepClean(task) as MyCarTask;
  }

  async reminderAdd(input: ReminderAddInput, carId?: number): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const task = this.buildReminder(record, input, state.Stock);
      if (Array.isArray(task.detailes)) this.validateReminderReferences(state, record, task.detailes);
      record.tasks.unshift(task);
      return { added: true, carId: record.car.id, reminder: task };
    });
  }

  async reminderUpdate(id: number, patch: ReminderUpdateInput, carId?: number): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const taskIndex = record.tasks.findIndex((task) => task.id === id);
      if (taskIndex < 0) throw new NotFoundError(`Reminder with id ${id} was not found.`);
      const updated: MyCarTask = { ...record.tasks[taskIndex] };
      if (patch.event !== undefined) {
        if (patch.event !== "service" && patch.event !== "other") throw new ValidationError('Reminder event must be "service" or "other".');
        updated.event = patch.event;
      }
      if (patch.type !== undefined) updated.type = patch.type;
      if (patch.name !== undefined) {
        if (patch.name.trim() === "") throw new ValidationError("name cannot be empty.");
        updated.name = patch.name.trim();
      }
      if (patch.wallet !== undefined) updated.wallet = String(requireNonNegative(patch.wallet, "wallet"));
      if (patch.adress !== undefined) updated.adress = patch.adress;
      if (patch.information !== undefined) updated.information = patch.information;
      if (patch.date !== undefined) {
        if (!isValidDateTime(patch.date)) throw new ValidationError(`Invalid reminder date "${patch.date}".`);
        updated.date = patch.date;
      }
      if (patch.time !== undefined) updated.time = patch.time === "" ? undefined : this.validateInterval(patch.time);
      if (patch.task_date !== undefined) {
        if (!isValidDate(patch.task_date)) throw new ValidationError(`Invalid task_date "${patch.task_date}".`);
        updated.task_date = patch.task_date;
      }
      if (patch.task_probeg !== undefined) updated.task_probeg = String(requireNonNegative(patch.task_probeg, "task_probeg"));
      if (patch.run !== undefined) updated.run = String(requireNonNegative(patch.run, "run"));
      if (patch.probeg !== undefined) updated.probeg = String(requireNonNegative(patch.probeg, "probeg"));
      if (patch.task_hours !== undefined) updated.task_hours = String(requireNonNegative(patch.task_hours, "task_hours"));
      if (patch.hours !== undefined) updated.hours = String(requireNonNegative(patch.hours, "hours"));
      if (patch.run_hours !== undefined) updated.run_hours = String(requireNonNegative(patch.run_hours, "run_hours"));
      for (const field of ["probeg_gasoline", "probeg_gas", "fuel_volume", "tank_volume"] as const) {
        if (patch[field] !== undefined) updated[field] = String(requireNonNegative(patch[field], field));
      }
      if (patch.detailes !== undefined) {
        updated.detailes = Array.isArray(patch.detailes) ? patch.detailes.map(normalizeDetailEntry) : [];
        this.validateReminderReferences(state, record, updated.detailes);
      }
      if (patch.done !== undefined) updated.done = patch.done;
      const taskProbeg = toNum(updated.task_probeg);
      let run = toNum(updated.run);
      const targetProbeg = toNum(updated.probeg);
      const runProvided = patch.run !== undefined;
      const probegProvided = patch.probeg !== undefined;
      if (run !== undefined && run === 0) {
        delete updated.run;
        run = undefined;
      }
      if (taskProbeg !== undefined) {
        if (probegProvided && runProvided && run !== undefined) {
          if (targetProbeg !== taskProbeg + run) {
            throw new ValidationError(`probeg must equal task_probeg + run (${taskProbeg + run}).`);
          }
        } else if (probegProvided && !runProvided) {
          if (targetProbeg === undefined || targetProbeg < taskProbeg) {
            throw new ValidationError("probeg must be >= task_probeg.");
          }
          if (run !== undefined) updated.run = String(targetProbeg - taskProbeg);
        } else if (run !== undefined) {
          updated.probeg = String(taskProbeg + run);
        } else if (runProvided) {
          if (probegProvided) {
            if (targetProbeg === undefined || targetProbeg < taskProbeg) {
              throw new ValidationError("probeg must be >= task_probeg.");
            }
          } else {
            delete updated.probeg;
          }
        }
      } else if (runProvided && run !== undefined) {
        throw new ValidationError("task_probeg is required when run is set.");
      }
      if (updated.event === "service" && (!updated.type || String(updated.type).trim() === "")) {
        throw new ValidationError("type is required for a service reminder.");
      }
      if (updated.time) this.validateInterval(String(updated.time));
      const hasTriggerAfterUpdate =
        Boolean(updated.date) ||
        (toNum(updated.probeg) ?? 0) > 0 ||
        (toNum(updated.run) ?? 0) > 0 ||
        (toNum(updated.run_hours) ?? 0) > 0 ||
        (toNum(updated.fuel_volume) ?? 0) > 0 ||
        (toNum(updated.tank_volume) ?? 0) > 0 ||
        (toNum(updated.probeg_gasoline) ?? 0) > 0 ||
        (toNum(updated.probeg_gas) ?? 0) > 0;
      if (!hasTriggerAfterUpdate) {
        throw new ValidationError(
          "A reminder needs at least one positive trigger: date, probeg/run, run_hours, fuel_volume, tank_volume, probeg_gasoline or probeg_gas.",
        );
      }
      record.tasks[taskIndex] = deepClean(updated) as MyCarTask;
      return { updated: true, carId: record.car.id, reminder: record.tasks[taskIndex] };
    });
  }

  async reminderComplete(id: number, input: ReminderCompleteInput = {}, carId?: number): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const task = record.tasks.find((item) => item.id === id);
      if (!task) throw new NotFoundError(`Reminder with id ${id} was not found.`);
      const odo = computeOdometer(record);
      const hasTime = Boolean(task.time && task.time !== "false");
      const run = toNum(task.run) ?? 0;
      const runHours = toNum(task.run_hours) ?? 0;
      const hasSchedule = hasTime || run > 0 || runHours > 0;

      if (input.date !== undefined && !isValidDate(input.date)) throw new ValidationError(`Invalid date "${input.date}". Expected YYYY-MM-DD.`);
      if (input.probeg !== undefined) requireNonNegative(input.probeg, "probeg");
      if (input.hours !== undefined) requireNonNegative(input.hours, "hours");

      const previousDate = typeof task.date === "string" ? task.date : "";
      const timeOfDay = /T\d{2}:\d{2}$/.test(previousDate) ? previousDate.slice(11, 16) : "00:00";
      if (hasSchedule) {
        const taskDate = input.date ?? formatDate();
        const taskProbeg = input.probeg !== undefined ? Number(input.probeg) : odo.lastProbeg ?? 0;
        const taskHours = input.hours !== undefined ? Number(input.hours) : odo.lastHours ?? 0;
        task.task_date = taskDate;
        task.task_probeg = taskProbeg;
        if (task.hours !== undefined || task.run_hours !== undefined) task.task_hours = taskHours;
        if (hasTime && task.time) task.date = addIntervalToDate(taskDate, String(task.time), timeOfDay);
        if (task.fuel_volume) task.fuel_date = taskDate;
        if (run > 0) task.probeg = taskProbeg + run;
        if (runHours > 0) {
          task.hours = taskHours + runHours;
        }
        task.done = false;
      } else {
        task.done = formatDateTimeLocal();
        if (odo.lastProbeg !== null) task.task_probeg = odo.lastProbeg;
      }
      return {
        completed: true,
        carId: record.car.id,
        reminder: task,
        suggestedEvent: task.event,
        message: `Reminder "${task.name}" marked as done. Ask the user whether to add the "${task.event}" event for it.`,
      };
    });
  }

  async reminderDelete(id: number, carId?: number, confirm = false): Promise<Record<string, unknown>> {
    if (confirm !== true) {
      throw new ValidationError("Deleting a reminder is irreversible. Pass confirm=true after explicit user confirmation.");
    }
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const taskIndex = record.tasks.findIndex((task) => task.id === id);
      if (taskIndex < 0) throw new NotFoundError(`Reminder with id ${id} was not found.`);
      const [removed] = record.tasks.splice(taskIndex, 1);
      return { deleted: true, carId: record.car.id, reminder: removed };
    });
  }

  // ---------- details ----------

  async detailsList(carId?: number, includeArchived = true): Promise<Record<string, unknown>> {
    return this.read((state, session) => {
      const index = this.resolveCarIndex(state, session ?? {}, carId);
      const record = state.CarsData[index];
      const details = record.events
        .filter((event) => event.event === "detail")
        .filter((event) => includeArchived || !event.archive)
        .map((event) => {
          const history = Array.isArray(event.history) ? event.history : [];
          const last = history.length > 0 ? history[history.length - 1] : null;
          return {
            ...event,
            installed: last?.event === "install",
            archived: Boolean(event.archive),
          };
        });
      return { carId: record.car.id, total: details.length, details };
    });
  }

  private detailBase(input: DetailAddInput): Record<string, unknown> {
    const name = (input.name ?? "").trim();
    if (!name) throw new ValidationError("name is required for a detail.");
    const rawType = (input.type ?? "").trim();
    if (!rawType) throw new ValidationError("type (category) is required for a detail.");
    const type = rawType === "Шины" ? "Tires" : rawType;
    const base: Record<string, unknown> = {
      type,
      name,
      photos: [],
      photosLink: [],
      position: [],
    };
    if (input.info) base.info = input.info;
    if (input.information) base.information = input.information;
    if (input.a) base.a = input.a;
    if (input.a0) base.a0 = input.a0;
    if (input.m) base.m = input.m;
    for (const field of ["p", "q", "s", "probegEnd", "probegEnd0", "hoursEnd", "hoursEnd0", "fuel_volume", "tank_volume"] as const) {
      if (input[field] !== undefined) base[field] = String(requireNonNegative(input[field], field));
    }
    if (input.u === "pcs" || input.u === "l") base.u = input.u;
    if (input.date !== undefined) {
      if (!isValidDate(input.date)) throw new ValidationError(`Invalid date "${input.date}". Expected YYYY-MM-DD.`);
      base.date = input.date;
    }
    if (input.dateEnd0 !== undefined) {
      if (!isValidDate(input.dateEnd0)) throw new ValidationError(`Invalid dateEnd0 "${input.dateEnd0}". Expected YYYY-MM-DD.`);
      base.dateEnd0 = input.dateEnd0;
    }
    if (input.adress) base.adress = input.adress;
    if (input.season !== undefined && input.season !== "" && !["summer", "winter", "all_season"].includes(input.season)) {
      throw new ValidationError('season must be "summer", "winter" or "all_season".');
    }
    if (type === "Tires") {
      base.season = input.season && input.season !== "" ? input.season : "all_season";
    }
    return base;
  }

  async detailAdd(input: DetailAddInput, carId?: number): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const odo = computeOdometer(record);
      const base = this.detailBase(input);
      const id = nextTimestampId([...record.events, ...state.Stock]);
      const date = input.date ?? formatDate();
      const history: HistoryEntry[] = Array.isArray(input.history)
        ? input.history.map(normalizeHistoryEntry)
        : input.installed === false
          ? []
          : [
              {
                event: "install",
                date,
                probeg: input.probeg !== undefined ? String(requireNonNegative(input.probeg, "probeg")) : odo.lastProbeg !== null ? String(odo.lastProbeg) : "",
              },
            ];
      const event: MyCarEvent = deepClean({
        ...base,
        id,
        event: "detail",
        date,
        ...(input.probegStart !== undefined ? { probegStart: String(requireNonNegative(input.probegStart, "probegStart")) } : {}),
        history: history.map((entry) => deepClean(entry)),
      }) as MyCarEvent;
      record.events.push(event);
      record.events = sortEvents(record.events);
      return { added: true, carId: record.car.id, detail: event };
    });
  }

  private findDetailLocation(state: MyCarState, carIndex: number, id: number): { kind: "event"; index: number; record: CarRecord; eventIndex: number } | { kind: "stock"; index: number; item: StockItem } | null {
    const record = state.CarsData[carIndex];
    const eventIndex = record.events.findIndex((event) => event.event === "detail" && event.id === id);
    if (eventIndex >= 0) return { kind: "event", index: carIndex, record, eventIndex };
    const stockIndex = state.Stock.findIndex((item) => item.id === id);
    if (stockIndex >= 0) return { kind: "stock", index: stockIndex, item: state.Stock[stockIndex] };
    return null;
  }

  async detailUpdate(id: number, patch: DetailUpdateInput, carId?: number): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const eventIndex = record.events.findIndex((event) => event.event === "detail" && event.id === id);
      if (eventIndex < 0) throw new NotFoundError(`Detail with id ${id} was not found on this car.`);
      const updated: MyCarEvent = { ...record.events[eventIndex] };
      applyDetailPatch(updated, patch);
      record.events[eventIndex] = deepClean(updated) as MyCarEvent;
      return { updated: true, carId: record.car.id, detail: record.events[eventIndex] };
    });
  }

  async detailFollow(
    id: number,
    input: { action: "install" | "remove" | "archive" | "unarchive"; date?: string; probeg?: string | number; hours?: string | number },
    carId?: number,
  ): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const session = this.requireSession();
      const findCarIndex = (): number => {
        if (carId !== undefined) {
          const explicit = state.CarsData.findIndex((item) => item.car.id === carId);
          if (explicit < 0) throw new NotFoundError(`Car with id ${carId} was not found.`);
          return explicit;
        }
        if (session.activeCarId !== undefined) {
          const selected = state.CarsData.findIndex((item) => item.car.id === session.activeCarId);
          if (selected >= 0) return selected;
        }
        const active = state.CarsData.filter((item) => !item.car.archive);
        return active.length === 1 ? state.CarsData.indexOf(active[0]) : -1;
      };
      const carIndex = findCarIndex();
      const record = carIndex >= 0 ? state.CarsData[carIndex] : undefined;
      const event = record?.events.find((item) => item.event === "detail" && item.id === id);
      if (event && record) {
        if (input.action === "archive" || input.action === "unarchive") {
          event.archive = input.action === "archive";
          return { updated: true, carId: record.car.id, detail: event };
        }
        const date = input.date ?? formatDate();
        if (!isValidDate(date)) throw new ValidationError(`Invalid date "${date}". Expected YYYY-MM-DD.`);
        const odo = computeOdometer(record);
        const probeg = input.probeg !== undefined ? requireNonNegative(input.probeg, "probeg") : odo.lastProbeg ?? undefined;
        const history = Array.isArray(event.history) ? event.history : [];
        const entry: HistoryEntry = {
          event: input.action,
          date,
          ...(probeg !== undefined ? { probeg: String(probeg) } : {}),
          ...(input.hours !== undefined ? { hours: String(requireNonNegative(input.hours, "hours")) } : {}),
        };
        event.history = [...history, entry];
        return { updated: true, carId: record.car.id, detail: event, historyEntry: entry };
      }
      const stockIndex = state.Stock.findIndex((item) => Number(item.id) === id);
      if (stockIndex >= 0) {
        if (input.action === "archive" || input.action === "unarchive") {
          state.Stock[stockIndex].archive = input.action === "archive";
          return { updated: true, stockItem: state.Stock[stockIndex] };
        }
        throw new ValidationError(
          `Id ${id} is a stock item, not an installed detail. Install it via mycar_service_add with detailes [{d:${id}}] or archive it with mycar_stock_update.`,
        );
      }
      if (carIndex < 0) {
        // Let resolveCarIndex report "multiple cars" / "no active cars".
        this.resolveCarIndex(state, session, carId);
      }
      throw new NotFoundError(`Detail with id ${id} was not found on this car.`);
    });
  }

  async detailDelete(id: number, carId?: number, confirm = false): Promise<Record<string, unknown>> {
    if (confirm !== true) {
      throw new ValidationError("Deleting a detail is irreversible. Pass confirm=true after explicit user confirmation.");
    }
    return this.mutate((state) => {
      const session = this.requireSession();
      const index = this.resolveCarIndex(state, session, carId);
      const record = state.CarsData[index];
      const eventIndex = record.events.findIndex((event) => event.event === "detail" && event.id === id);
      if (eventIndex < 0) throw new NotFoundError(`Detail with id ${id} was not found on this car.`);
      const [removed] = record.events.splice(eventIndex, 1);
      this.cleanupDetailReferences(state, id);
      return { deleted: true, carId: record.car.id, detail: removed };
    });
  }

  // ---------- stock ----------

  async stockList(): Promise<Record<string, unknown>> {
    return this.read((state) => ({
      total: state.Stock.length,
      items: state.Stock,
    }));
  }

  async stockAdd(input: DetailAddInput): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const base = this.detailBase(input);
      const usedIds: Array<{ id?: number | string }> = [...state.Stock];
      for (const rec of state.CarsData) usedIds.push(...rec.events, ...rec.tasks);
      const item: StockItem = deepClean({
        ...base,
        id: nextTimestampId(usedIds),
        event: "stock",
        car: ["stock"],
        date: input.date ?? formatDate(),
        history: [],
      }) as unknown as StockItem;
      state.Stock.unshift(item);
      return { added: true, item };
    });
  }

  async stockUpdate(id: number, patch: DetailUpdateInput): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const index = state.Stock.findIndex((item) => item.id === id);
      if (index < 0) throw new NotFoundError(`Stock item with id ${id} was not found.`);
      const updated: StockItem = { ...state.Stock[index] };
      applyDetailPatch(updated, patch);
      state.Stock[index] = deepClean(updated) as StockItem;
      return { updated: true, item: state.Stock[index] };
    });
  }

  async stockDelete(id: number, confirm = false): Promise<Record<string, unknown>> {
    if (confirm !== true) {
      throw new ValidationError("Deleting a stock item is irreversible. Pass confirm=true after explicit user confirmation.");
    }
    return this.mutate((state) => {
      const index = state.Stock.findIndex((item) => item.id === id);
      if (index < 0) throw new NotFoundError(`Stock item with id ${id} was not found.`);
      const [removed] = state.Stock.splice(index, 1);
      this.cleanupDetailReferences(state, id);
      return { deleted: true, item: removed };
    });
  }

  // ---------- notes ----------

  async notesList(filter: { query?: string; includeArchived?: boolean; tag?: string } = {}): Promise<Record<string, unknown>> {
    return this.read((state) => {
      let notes = state.Notes;
      if (!filter.includeArchived) notes = notes.filter((note) => !note.archive);
      if (filter.query) {
        const q = filter.query.toLowerCase();
        notes = notes.filter((note) => `${note.name ?? ""}\n${note.note ?? ""}`.toLowerCase().includes(q));
      }
      if (filter.tag) {
        const tag = filter.tag.toLowerCase();
        notes = notes.filter((note) => Array.isArray(note.tags) && note.tags.some((t) => String(t.name ?? "").toLowerCase() === tag));
      }
      return { total: notes.length, notes };
    });
  }

  async noteSave(input: NoteSaveInput): Promise<Record<string, unknown>> {
    return this.mutate((state) => {
      const now = Date.now();
      const tags = Array.isArray(input.tags)
        ? input.tags
            .map((tag) => (typeof tag === "string" ? { id: tag, name: tag } : { id: tag.id ?? tag.name, name: tag.name, ...(tag.car !== undefined ? { car: tag.car } : {}) }))
            .filter((tag) => tag.name && String(tag.name).trim() !== "")
        : [];
      if (input.id) {
        const index = state.Notes.findIndex((note) => String(note.id) === String(input.id));
        if (index < 0) throw new NotFoundError(`Note with id ${input.id} was not found.`);
        const existing = state.Notes[index];
        const nextName = input.name !== undefined ? input.name.trim() : (existing.name ?? "");
        const nextText = input.note !== undefined ? input.note.trim() : (existing.note ?? "");
        if (!nextName && !nextText) throw new ValidationError("A note needs a title or text.");
        const updated = deepClean({
          ...existing,
          name: nextName,
          note: nextText,
          edit: now,
          tags: input.tags !== undefined ? tags : existing.tags ?? [],
        }) as Note;
        updated.archive = input.archive !== undefined ? (input.archive ? true : "") : existing.archive ?? "";
        state.Notes[index] = updated;
        return { saved: true, updated: true, note: updated };
      }
      const name = (input.name ?? "").trim();
      const text = (input.note ?? "").trim();
      if (!name && !text) throw new ValidationError("A note needs a title or text.");
      const id = String(now);
      const note = deepClean({
        id,
        edit: now,
        name,
        note: text,
        photos: [],
        tags,
      }) as unknown as Note;
      note.archive = input.archive ? true : "";
      state.Notes.unshift(note);
      return { saved: true, updated: false, note };
    });
  }

  async noteDelete(id: string, confirm = false): Promise<Record<string, unknown>> {
    if (confirm !== true) {
      throw new ValidationError("Deleting a note is irreversible. Pass confirm=true after explicit user confirmation.");
    }
    return this.mutate((state) => {
      const index = state.Notes.findIndex((note) => String(note.id) === String(id));
      if (index < 0) throw new NotFoundError(`Note with id ${id} was not found.`);
      const [removed] = state.Notes.splice(index, 1);
      return { deleted: true, note: removed };
    });
  }

  // ---------- settings ----------

  async settingsGet(): Promise<Record<string, unknown>> {
    return this.read((state) => settingsAppForOutput(state));
  }

  async settingsUpdate(patch: SettingsPatch): Promise<Record<string, unknown>> {
    if (patch.lang !== undefined && !LANGUAGES.includes(patch.lang as (typeof LANGUAGES)[number])) {
      throw new ValidationError(`lang must be one of: ${LANGUAGES.join(", ")}.`);
    }
    if (patch.units !== undefined && !UNITS.includes(patch.units as (typeof UNITS)[number])) {
      throw new ValidationError(`units must be one of: ${UNITS.join(", ")}.`);
    }
    if (patch.date_form !== undefined && !DATE_FORMATS.includes(patch.date_form as (typeof DATE_FORMATS)[number])) {
      throw new ValidationError(`date_form must be one of: ${DATE_FORMATS.join(", ")}.`);
    }
    if (patch.wallet_form !== undefined && !WALLET_FORMS.includes(patch.wallet_form as (typeof WALLET_FORMS)[number])) {
      throw new ValidationError(`wallet_form must be one of: ${WALLET_FORMS.join(", ")}.`);
    }
    if (patch.symbol !== undefined && patch.symbol.trim() === "") throw new ValidationError("symbol cannot be empty.");
    if (patch.wallet_fract !== undefined) {
      const n = toNum(patch.wallet_fract);
      if (n === undefined || !Number.isInteger(n) || n < 0 || n > 4) throw new ValidationError("wallet_fract must be an integer from 0 to 4.");
    }
    return this.mutate((state) => {
      const app: SettingsApp = { ...state.Settings.app };
      for (const field of ["lang", "symbol", "units", "wallet_form", "date_form", "fuelMarks", "hideData"] as const) {
        if (patch[field] !== undefined) (app as Record<string, unknown>)[field] = typeof patch[field] === "string" ? (patch[field] as string).trim() : patch[field];
      }
      if (patch.wallet_fract !== undefined) app.wallet_fract = String(toNum(patch.wallet_fract));
      for (const flag of ["price", "full", "expense", "adress_fuel", "fab", "mcy", "scan", "fuelMarkTrue", "date_year"] as const) {
        if (patch[flag] !== undefined) (app as Record<string, unknown>)[flag] = patch[flag] ? ["on"] : [];
      }
      state.Settings.app = deepClean(app);
      return { updated: true, settings: settingsAppForOutput(state) };
    });
  }

  /** Read-only freshness check: counts and server timestamp, no backup file. */
  async sync(): Promise<Record<string, unknown>> {
    return this.read((state) => ({
      synced: true,
      serverDate: state.date,
      summary: {
        cars: state.CarsData.length,
        events: state.CarsData.reduce((acc, record) => acc + record.events.length, 0),
        reminders: state.CarsData.reduce((acc, record) => acc + record.tasks.length, 0),
        stock: state.Stock.length,
        notes: state.Notes.length,
      },
    }));
  }

  async exportData(): Promise<Record<string, unknown>> {
    return this.read((state) => {
      const sanitized = sanitizeStateForExport(state);
      const backupPath = this.sessions.writeBackup(sanitized, "export");
      return {
        backupPath,
        summary: {
          cars: state.CarsData.length,
          events: state.CarsData.reduce((acc, record) => acc + record.events.length, 0),
          reminders: state.CarsData.reduce((acc, record) => acc + record.tasks.length, 0),
          stock: state.Stock.length,
          notes: state.Notes.length,
        },
        data: sanitized,
      };
    });
  }
}
