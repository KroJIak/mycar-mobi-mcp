import { ValidationError } from "./errors.js";
import type {
  CarInfo,
  CarRecord,
  DetailEntry,
  HistoryEntry,
  MyCarEvent,
  MyCarState,
  MyCarTask,
  Note,
  OdometerInfo,
  SettingsApp,
  StockItem,
} from "./types.js";

export const FUEL_TYPES = ["gasoline", "diesel", "gas", "gas_gasoline", "electric", "hybrid"] as const;
export const EVENT_TYPES = ["probeg", "fuel", "oil", "service", "other", "detail", "tank"] as const;
export const SERVICE_TYPES_RU = [
  "ТО",
  "Ремонт",
  "Замена",
  "Тюнинг",
  "Запчасть",
  "Диагностика",
  "Шиномонтаж",
  "Другое",
] as const;
export const DETAIL_CATEGORIES_RU = [
  "Шины",
  "Двигатель",
  "Трансмиссия",
  "Ходовая",
  "Управление",
  "Тормозная система",
  "Электрика",
  "Кузов",
  "Фильтр",
  "Топливо",
] as const;
export const UNITS = ["Europe", "Asia", "UK", "US"] as const;
export const DATE_FORMATS = ["DD.MM.YYYY", "MM-DD-YYYY", "DD-MM-YYYY", "DD/MM/YYYY", "YYYY-MM-DD"] as const;
export const LANGUAGES = ["ru", "uk", "en", "de", "bg", "by", "ro"] as const;
export const WALLET_FORMS = ["ru", "en"] as const;
export const TRANSMISSIONS = ["", "mechanic", "automatic", "robot", "variator"] as const;
export const ENGINES = ["", "gasoline", "diesel", "gas", "hybrid", "electric"] as const;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Remove empty strings, null/undefined and empty objects; arrays are preserved. */
export function deepClean<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .map((item) => deepClean(item))
      .filter((item) => item !== undefined && item !== null && item !== "") as T;
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(value)) {
      if (raw === undefined || raw === null) continue;
      if (typeof raw === "string" && raw.trim() === "") continue;
      const cleaned = deepClean(raw);
      if (isRecord(cleaned) && Object.keys(cleaned).length === 0) continue;
      out[key] = cleaned;
    }
    return out as T;
  }
  if (typeof value === "string") return value.trim() as T;
  return value;
}

export function toStr(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? undefined : trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

export function toNum(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

export function toFlag(value: unknown): string[] {
  if (Array.isArray(value)) return value.includes("on") ? ["on"] : [];
  if (value === true || value === "on" || value === "true") return ["on"];
  return [];
}

export function normalizeState(raw: unknown): MyCarState {
  if (!isRecord(raw)) throw new ValidationError("MyCar server returned an unexpected payload (not an object).");
  const cars = Array.isArray(raw.CarsData) ? raw.CarsData : [];
  const carsData: CarRecord[] = cars.filter(isRecord).map((record) => {
    const car = isRecord(record.car) ? (record.car as CarInfo) : ({} as CarInfo);
    return {
      car: { ...car, id: toNum(car.id) ?? 0, mark: typeof car.mark === "string" ? car.mark : "" },
      events: Array.isArray(record.events) ? (record.events.filter(isRecord) as MyCarEvent[]) : [],
      tasks: Array.isArray(record.tasks) ? (record.tasks.filter(isRecord) as MyCarTask[]) : [],
    };
  });
  const settings = isRecord(raw.Settings) ? raw.Settings : {};
  const app = isRecord(settings.app) ? (settings.app as SettingsApp) : {};
  return {
    CarsData: carsData,
    Settings: { ...settings, app },
    Notes: Array.isArray(raw.Notes) ? (raw.Notes.filter(isRecord) as Note[]) : [],
    Stock: Array.isArray(raw.Stock) ? (raw.Stock.filter(isRecord) as StockItem[]) : [],
    date: typeof raw.date === "string" ? raw.date : raw.date != null ? String(raw.date) : "",
  };
}

const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function isValidDateTime(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_TIME_RE.test(value)) return false;
  const [datePart, timePart] = value.split("T");
  if (!isValidDate(datePart)) return false;
  const [hh, mm] = timePart.split(":").map(Number);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export function formatDateTimeLocal(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDateTimeLocal(value: string): Date {
  if (!isValidDateTime(value)) throw new ValidationError(`Invalid date/time "${value}". Expected YYYY-MM-DDTHH:mm.`);
  const [datePart, timePart] = value.split("T");
  const [y, m, d] = datePart.split("-").map(Number);
  const [hh, mm] = timePart.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

export function parseDateOnly(value: string): Date {
  if (!isValidDate(value)) throw new ValidationError(`Invalid date "${value}". Expected YYYY-MM-DD.`);
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addIntervalToDate(taskDate: string, interval: string, timeOfDay = "00:00"): string {
  const match = /^([1-9]\d*)(year|month|week|day)$/.exec(interval);
  if (!match) throw new ValidationError(`Invalid repeat interval "${interval}". Use e.g. 1year, 6month, 2week, 30day.`);
  const amount = Number(match[1]);
  const unit = match[2];
  if (!isValidDate(taskDate)) throw new ValidationError(`Invalid task_date "${taskDate}". Expected YYYY-MM-DD.`);
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(timeOfDay) ? timeOfDay : "00:00";
  const [y, m, d] = taskDate.split("-").map(Number);
  let year = y;
  let month = m - 1;
  let day = d;
  if (unit === "year") {
    year += amount;
  } else if (unit === "month") {
    month += amount;
    year += Math.floor(month / 12);
    month = ((month % 12) + 12) % 12;
    const lastDay = new Date(year, month + 1, 0).getDate();
    day = Math.min(day, lastDay);
  } else {
    const date = new Date(year, month, day);
    date.setDate(date.getDate() + (unit === "week" ? amount * 7 : amount));
    return `${formatDate(date)}T${time}`;
  }
  const lastDay = new Date(year, month + 1, 0).getDate();
  day = Math.min(day, lastDay);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month + 1)}-${pad(day)}T${time}`;
}

export function sortEvents<T extends { date?: string; probeg?: string | number; id?: number }>(events: T[]): T[] {
  return [...events].sort((a, b) => {
    const d1 = a.date ? new Date(a.date).getTime() : NaN;
    const d2 = b.date ? new Date(b.date).getTime() : NaN;
    if (Number.isFinite(d1) && Number.isFinite(d2) && d1 !== d2) return d2 - d1;
    const p1 = toNum(a.probeg);
    const p2 = toNum(b.probeg);
    if (p1 !== undefined && p2 !== undefined && p1 !== p2) return p2 - p1;
    const i1 = toNum(a.id) ?? 0;
    const i2 = toNum(b.id) ?? 0;
    return i2 - i1;
  });
}

interface OdometerPoint {
  date: string;
  probeg: number;
  probegGasoline?: number;
}

export function computeOdometer(record: CarRecord, excludeEventId?: number): OdometerInfo {
  const points: OdometerPoint[] = [];
  const hoursPoints: Array<{ date: string; hours: number }> = [];
  const car = record.car;

  const startProbeg = toNum(car.start_probeg);
  if (startProbeg !== undefined && isValidDate(car.start_date)) {
    points.push({ date: `${car.start_date}T00:00`, probeg: startProbeg });
  }

  for (const event of record.events) {
    if (excludeEventId !== undefined && event.id === excludeEventId) continue;
    const date = typeof event.date === "string" ? event.date : "";
    if (!date || !Number.isFinite(new Date(date).getTime())) continue;

    if (event.event === "detail" && Array.isArray(event.history) && event.history.length > 0) {
      const last = event.history[event.history.length - 1];
      const probeg = toNum(last?.probeg);
      if (last && probeg !== undefined && Number.isFinite(new Date(last.date).getTime())) {
        points.push({ date: `${last.date}T00:00`, probeg });
      }
      continue;
    }

    const probeg = toNum(event.probeg);
    if (probeg !== undefined && probeg !== 0) {
      const pg = toNum(event.probeg_gasoline);
      points.push({ date, probeg, ...(pg !== undefined ? { probegGasoline: pg } : {}) });
    }
    const hours = toNum(event.hours);
    if (hours !== undefined) {
      hoursPoints.push({ date, hours });
    }
  }

  points.sort((a, b) => {
    const diff = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (diff !== 0) return diff;
    return b.probeg - a.probeg;
  });
  hoursPoints.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const last = points[0];
  const lastHours = hoursPoints[0];
  return {
    lastProbeg: last ? last.probeg : null,
    lastHours: lastHours ? lastHours.hours : null,
    lastProbegGasoline: points.find((p) => p.probegGasoline !== undefined)?.probegGasoline ?? null,
  };
}

export function oldProbeg(car: CarInfo, value: number, date?: string | true): number {
  const oldP = toNum(car.old_probeg);
  const newP = toNum(car.new_probeg);
  const threshold = car.new_probeg_date ? new Date(car.new_probeg_date).getTime() : NaN;
  const applies = oldP !== undefined && newP !== undefined && (date === true || (date && Number.isFinite(threshold) && new Date(date).getTime() >= threshold));
  return applies ? oldP - newP + value : value;
}

export function newProbeg(car: CarInfo, value: number): number {
  const oldP = toNum(car.old_probeg);
  const newP = toNum(car.new_probeg);
  if (oldP === undefined || newP === undefined) return value;
  const converted = value - oldP + newP;
  return converted > newP ? converted : value;
}

export function validateProbegAgainstLast(lastProbeg: number | null, probeg: number, force = false): void {
  if (lastProbeg === null || force) return;
  if (probeg < lastProbeg) {
    throw new ValidationError(
      `Odometer ${probeg} is lower than the current odometer ${lastProbeg}. Check the value or pass force=true if the dashboard was replaced.`,
    );
  }
  if (lastProbeg >= 1000 && probeg >= lastProbeg + 25000) {
    throw new ValidationError(
      `Odometer ${probeg} is more than 25,000 km above the current odometer ${lastProbeg}. Check the value or pass force=true.`,
    );
  }
}

/** Reject events whose odometer contradicts the date ordering of other events. */
export function validateOdometerTimeline(
  events: MyCarEvent[],
  candidate: { date?: string; probeg?: string | number; id?: number },
  force = false,
): void {
  if (force) return;
  const probeg = toNum(candidate.probeg);
  const date = candidate.date;
  if (probeg === undefined || !date || !isValidDateTime(date)) return;
  const candidateTime = new Date(date).getTime();
  for (const event of events) {
    if (event.id === candidate.id) continue;
    const otherProbeg = toNum(event.probeg);
    const otherDate = event.date;
    if (otherProbeg === undefined || !otherDate || !isValidDateTime(otherDate)) continue;
    const otherTime = new Date(otherDate).getTime();
    if (otherTime < candidateTime && otherProbeg > probeg) {
      throw new ValidationError(
        `Odometer ${probeg} at ${date} is lower than ${otherProbeg} recorded earlier (${otherDate}). Check the date/odometer or pass force=true.`,
      );
    }
    if (otherTime > candidateTime && otherProbeg < probeg) {
      throw new ValidationError(
        `Odometer ${probeg} at ${date} is higher than ${otherProbeg} recorded later (${otherDate}). Check the date/odometer or pass force=true.`,
      );
    }
  }
}

export function nextTimestampId(existing: Array<{ id?: number | string }> = []): number {
  const ids = new Set(existing.map((item) => Number(item.id)).filter((n) => Number.isFinite(n)));
  let id = Date.now();
  while (ids.has(id)) id += 1;
  return id;
}

export function normalizeDetailEntry(raw: unknown): DetailEntry {
  if (!isRecord(raw)) throw new ValidationError("Each detail entry must be an object.");
  const entry: DetailEntry = {};
  const strFields = ["n", "info", "information", "a", "a0", "m", "type", "season", "date", "adress"] as const;
  for (const field of strFields) {
    const value = toStr(raw[field]);
    if (value !== undefined) entry[field] = value;
  }
  for (const field of ["p", "q", "s"] as const) {
    const value = toStr(raw[field]);
    if (value !== undefined) entry[field] = value;
  }
  if (raw.u === "pcs" || raw.u === "l") entry.u = raw.u;
  if (raw.e === "work") entry.e = "work";
  for (const field of ["f", "f2", "d", "id", "id0"] as const) {
    const value = raw[field];
    if (typeof value === "number" && Number.isFinite(value)) entry[field] = value;
    else if (typeof value === "string" && value.trim() !== "") entry[field] = value;
  }
  if (Array.isArray(raw.history)) entry.history = raw.history.filter(isRecord) as unknown as HistoryEntry[];
  return entry;
}

export function normalizeHistoryEntry(raw: unknown): HistoryEntry {
  if (!isRecord(raw)) throw new ValidationError("Each history entry must be an object.");
  if (raw.event !== "install" && raw.event !== "remove") {
    throw new ValidationError('History entry event must be "install" or "remove".');
  }
  if (!isValidDate(raw.date)) throw new ValidationError(`Invalid history date "${String(raw.date)}". Expected YYYY-MM-DD.`);
  const entry: HistoryEntry = { event: raw.event, date: raw.date };
  if (raw.probeg !== undefined && raw.probeg !== "") {
    const probeg = toNum(raw.probeg);
    if (probeg === undefined || probeg < 0) throw new ValidationError("History probeg must be a non-negative number.");
    entry.probeg = String(probeg);
  }
  if (raw.hours !== undefined && raw.hours !== "") {
    const hours = toNum(raw.hours);
    if (hours === undefined || hours < 0) throw new ValidationError("History hours must be a non-negative number.");
    entry.hours = String(hours);
  }
  return entry;
}

export function sanitizeStateForExport(state: MyCarState): Record<string, unknown> {
  const settings: Record<string, unknown> = { ...state.Settings };
  const user = isRecord(settings.user) ? { ...settings.user } : undefined;
  if (user) {
    delete user.uid;
    delete user.photoURL;
  }
  const sanitizedSettings: Record<string, unknown> = { ...settings };
  if (user) sanitizedSettings.user = user;
  delete sanitizedSettings.disk;
  delete sanitizedSettings.token;
  delete sanitizedSettings.YDisk;
  delete sanitizedSettings.GDisk;
  delete sanitizedSettings.device;
  return {
    CarsData: state.CarsData,
    Settings: sanitizedSettings,
    Notes: state.Notes,
    Stock: state.Stock,
    date: state.date,
  };
}

export function settingsAppForOutput(state: MyCarState): Record<string, unknown> {
  const app = { ...state.Settings.app };
  const settings = state.Settings;
  return {
    app,
    size: settings.size,
    theme: settings.theme,
    user: settings.user
      ? {
          displayName: settings.user.displayName,
          email: settings.user.email,
          providerId: settings.user.providerId,
        }
      : undefined,
    devicesCount: Array.isArray(settings.device) ? settings.device.length : 0,
    version: settings.version,
    versionCode: settings.versionCode,
  };
}
