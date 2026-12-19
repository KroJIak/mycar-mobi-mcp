import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { MyCarApi } from "../src/api.js";
import { ConflictError, NotFoundError } from "../src/errors.js";
import { MyCarService } from "../src/service.js";
import { SessionStore } from "../src/session.js";
import type { MyCarState } from "../src/types.js";

export const TEST_UID = "u1d2e3f4g5h6i7j8k9l0m1n2o3p4";
export const CAR_ID = 1734567890123;

export function makeState(): MyCarState {
  return {
    CarsData: [
      {
        car: {
          id: CAR_ID,
          ts: "auto",
          mark: "LADA (ВАЗ)",
          model: "Largus",
          name: "Семейная",
          year: "2015",
          fuel: "gasoline",
          engine: "gasoline",
          transmission: "mechanic",
          volume: "1.6",
          power: "106",
          way: "km",
          hour: [],
          probeg: "120900",
          volume_tank: "50",
          volume_tank_gas: "",
          oil: ["on"],
          tank: ["on"],
          gas: [],
          other: "",
          number: "А123ВС77",
          sts: "",
          vin: "",
          other_number: "",
          osago: "",
          kasko: "",
          start_probeg: "85000",
          start_price: "520000",
          start_date: "2021-04-10",
          finish_price: "",
          new_probeg: "",
          old_probeg: "",
          new_probeg_date: "",
          archive: false,
          photos: [],
        },
        events: [
          {
            id: 1734567900001,
            event: "probeg",
            date: "2026-12-01T10:00",
            probeg: "120000",
            information: "Начало учёта",
            photos: [],
            photosLink: [],
            position: [],
          },
        ],
        tasks: [],
      },
    ],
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
      size: "small",
      theme: "theme-dark",
      user: {
        uid: TEST_UID,
        displayName: "Test Driver",
        email: "driver@example.com",
        photoURL: "https://example.com/photo.jpg",
        providerId: "password",
      },
      device: [{ d: 1797672894620, m: "Chrome", u: "browser-uuid-example", v: "158" }],
      GDisk: "folder-example",
      disk: { g: { access_token: "google-secret" }, y: { access_token: "yandex-secret" } },
      YDisk: "yandex-disk-secret",
      token: "fcm-secret",
      version: "2.2.301",
      versionCode: "22301",
    },
    Notes: [],
    Stock: [],
    date: "1797677999000",
  };
}

export class FakeApi {
  state: MyCarState;
  date: string;
  saveCalls = 0;
  getStateCalls = 0;
  failSaves = 0;
  conflictOnce = false;
  lastUid?: string;
  readonly knownUids: Set<string>;

  constructor(state: MyCarState = makeState(), knownUids: string[] = [TEST_UID]) {
    this.state = structuredClone(state);
    this.date = state.date;
    this.knownUids = new Set(knownUids);
  }

  allowUid(uid: string): void {
    this.knownUids.add(uid);
  }

  async getState(uid: string): Promise<MyCarState> {
    this.lastUid = uid;
    this.getStateCalls += 1;
    if (!this.knownUids.has(uid)) throw new NotFoundError("MyCar account was not found");
    const copy = structuredClone(this.state);
    copy.date = this.date;
    return copy;
  }

  async getDate(uid: string): Promise<string> {
    void uid;
    if (this.conflictOnce) {
      this.conflictOnce = false;
      this.date = String(Number(this.date) + 1000);
      this.state.date = this.date;
    }
    return this.date;
  }

  async saveState(uid: string, state: MyCarState): Promise<void> {
    if (this.failSaves > 0) {
      this.failSaves -= 1;
      throw new ConflictError("Simulated save conflict");
    }
    this.saveCalls += 1;
    this.knownUids.add(uid);
    this.state = structuredClone(state);
    this.state.date = this.date;
  }
}

export function tempDir(prefix = "mycar-test-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function makeService(options: { api?: FakeApi; state?: MyCarState; authenticated?: boolean } = {}) {
  const dir = tempDir();
  const sessions = new SessionStore({ dir });
  if (options.authenticated !== false) {
    sessions.save({
      uid: TEST_UID,
      email: "driver@example.com",
      displayName: "Test Driver",
      providerId: "password",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
  }
  const api = options.api ?? new FakeApi(options.state);
  const service = new MyCarService({
    api: api as unknown as MyCarApi,
    sessions,
  });
  return { service, api, sessions, dir };
}
