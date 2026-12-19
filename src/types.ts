export type FuelType = "gasoline" | "diesel" | "gas" | "gas_gasoline" | "electric" | "hybrid";
export type EventType = "probeg" | "fuel" | "oil" | "service" | "other" | "detail" | "tank";
export type UnitSystem = "Europe" | "Asia" | "UK" | "US";
export type DateFormat = "DD.MM.YYYY" | "MM-DD-YYYY" | "DD-MM-YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD";
export type Language = "ru" | "uk" | "en" | "de" | "bg" | "by" | "ro";

export interface CarInfo {
  id: number;
  ts?: string;
  mark: string;
  model?: string;
  name?: string;
  year?: string;
  fuel?: FuelType;
  engine?: string;
  transmission?: string;
  volume?: string;
  power?: string;
  way?: "km" | "mi";
  hour?: string[];
  hours?: string | number;
  probeg?: string | number;
  volume_tank?: string;
  volume_tank_gas?: string;
  oil?: string[];
  tank?: string[];
  gas?: string[];
  other?: string;
  number?: string;
  sts?: string;
  vin?: string;
  other_number?: string;
  osago?: string;
  kasko?: string;
  start_probeg?: string;
  start_price?: string;
  start_date?: string;
  finish_price?: string;
  new_probeg?: string;
  old_probeg?: string;
  new_probeg_date?: string;
  archive?: boolean;
  photos?: string[];
  [key: string]: unknown;
}

export interface HistoryEntry {
  event: "install" | "remove";
  date: string;
  probeg?: string | number;
  hours?: string | number;
}

export interface DetailEntry {
  n?: string;
  info?: string;
  information?: string;
  a?: string;
  a0?: string;
  m?: string;
  p?: string | number;
  q?: string | number;
  s?: string | number;
  u?: "pcs" | "l";
  type?: string;
  season?: string;
  date?: string;
  adress?: string;
  e?: "work";
  f?: number | string;
  f2?: number | string;
  d?: number | string;
  id?: number | string;
  id0?: number | string;
  history?: HistoryEntry[];
  photos?: string[];
  photosLink?: string[];
  position?: number[];
  [key: string]: unknown;
}

export interface MyCarEvent {
  id: number;
  event: EventType | string;
  date?: string;
  type?: string;
  mark?: string;
  probeg?: string | number;
  hours?: string | number;
  probeg_gasoline?: string | number;
  wallet?: string | number;
  price?: string | number;
  volume?: string | number;
  full?: string[];
  name?: string;
  adress?: string;
  information?: string;
  profit?: false | "true";
  detailes?: DetailEntry[];
  history?: HistoryEntry[];
  archive?: boolean;
  photos?: string[];
  photosLink?: string[];
  position?: number[];
  [key: string]: unknown;
}

export interface MyCarTask {
  id: number;
  event: "service" | "other" | string;
  type?: string;
  name: string;
  wallet?: string | number;
  adress?: string;
  information?: string;
  probeg?: string | number;
  run?: string | number;
  date?: string;
  time?: string;
  task_date?: string;
  task_probeg?: string | number;
  task_hours?: string | number;
  hours?: string | number;
  run_hours?: string | number;
  done?: boolean | string;
  detailes?: DetailEntry[];
  photos?: string[];
  photosLink?: string[];
  position?: number[];
  [key: string]: unknown;
}

export interface CarRecord {
  car: CarInfo;
  events: MyCarEvent[];
  tasks: MyCarTask[];
}

export interface NoteTag {
  id?: string;
  name: string;
  car?: number | string;
  tags?: string;
  [key: string]: unknown;
}

export interface Note {
  id: string;
  edit: number;
  name: string;
  note: string;
  photos: string[];
  tags: NoteTag[];
  archive: true | "";
  [key: string]: unknown;
}

export interface StockItem {
  id: number;
  event: "stock" | string;
  car?: string[];
  type?: string;
  name: string;
  season?: string;
  info?: string;
  a?: string;
  a0?: string;
  m?: string;
  p?: string | number;
  q?: string | number;
  u?: "pcs" | "l";
  s?: string | number;
  adress?: string;
  information?: string;
  date?: string;
  probegStart?: string | number;
  probegEnd?: string | number;
  history?: HistoryEntry[];
  archive?: boolean;
  photos?: string[];
  photosLink?: string[];
  position?: number[];
  [key: string]: unknown;
}

export interface SettingsApp {
  lang?: Language | string;
  symbol?: string;
  units?: UnitSystem | string;
  wallet_fract?: string;
  wallet_form?: string;
  date_form?: DateFormat | string;
  price?: string[];
  full?: string[];
  expense?: string[];
  adress_fuel?: string[];
  fab?: string[];
  mcy?: string[];
  scan?: string[];
  fuelMarks?: string;
  fuelMarkTrue?: string[];
  date_year?: string[];
  hideData?: boolean;
  listComplete?: unknown;
  [key: string]: unknown;
}

export interface SettingsUser {
  uid: string;
  displayName?: string;
  email?: string;
  photoURL?: string;
  providerId?: string;
  provider?: string;
}

export interface MyCarSettings {
  app: SettingsApp;
  user?: SettingsUser;
  device?: Array<Record<string, unknown>>;
  disk?: Record<string, unknown>;
  GDisk?: string;
  YDisk?: string;
  token?: string;
  size?: string;
  theme?: string;
  version?: string;
  versionCode?: string;
  date?: number;
  online?: string;
  [key: string]: unknown;
}

export interface MyCarState {
  CarsData: CarRecord[];
  Settings: MyCarSettings;
  Notes: Note[];
  Stock: StockItem[];
  date: string;
}

export interface Session {
  uid: string;
  email?: string;
  displayName?: string;
  providerId?: string;
  activeCarId?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OdometerInfo {
  lastProbeg: number | null;
  lastHours: number | null;
  lastProbegGasoline: number | null;
}

export interface CarSummary {
  id: number;
  mark: string;
  model?: string;
  name?: string;
  year?: string;
  fuel?: string;
  way?: string;
  archive: boolean;
  eventsCount: number;
  tasksCount: number;
  lastProbeg: number | null;
  lastHours: number | null;
}
