import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { LoginProfile } from "../src/auth.js";
import { MyCarError, NotAuthenticatedError, ValidationError } from "../src/errors.js";
import type { MyCarEvent, MyCarTask } from "../src/types.js";
import { CAR_ID, FakeApi, TEST_UID, makeService, makeState } from "./helpers.js";

function carEvents(service: ReturnType<typeof makeService>["service"]) {
  return service.api.getState(TEST_UID).then((s) => s.CarsData[0].events);
}

describe("auth", () => {
  it("reports signed-out state with a login hint", () => {
    const { service } = makeService({ authenticated: false });
    const status = service.authStatus();
    expect(status.authenticated).toBe(false);
    expect(String(status.hint)).toContain("mycar_auth_login");
  });

  it("throws NOT_AUTHENTICATED from data tools without a session", async () => {
    const { service } = makeService({ authenticated: false });
    await expect(service.carsList()).rejects.toBeInstanceOf(NotAuthenticatedError);
  });

  it("saves a uid session after verifying it on the server and masks the uid in output", async () => {
    const { service, sessions, api } = makeService({ authenticated: false });
    const result = await service.authLogin({ method: "uid", uid: TEST_UID });
    expect(result.authenticated).toBe(true);
    expect(result.account).toBe("u1d2…o3p4");
    expect(JSON.stringify(result)).not.toContain(TEST_UID);
    expect(sessions.load()?.uid).toBe(TEST_UID);
    expect(api.lastUid).toBe(TEST_UID);
  });

  it("does not save a session when the uid is unknown on the server", async () => {
    const { service, sessions, api } = makeService({ authenticated: false });
    const unknownUid = "unknownUid1234567890abcdef";
    await expect(service.authLogin({ method: "uid", uid: unknownUid })).rejects.toThrow(/not found/i);
    expect(api.lastUid).toBe(unknownUid);
    expect(sessions.load()).toBeNull();
  });

  it("rejects a malformed uid", async () => {
    const { service } = makeService({ authenticated: false });
    await expect(service.authLogin({ method: "uid", uid: "short" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("supports browser login through the injected implementation", async () => {
    const dir = makeService({ authenticated: false });
    const loginBrowserImpl = vi.fn(async (): Promise<LoginProfile> => ({
      uid: TEST_UID,
      email: "driver@example.com",
      displayName: "Test Driver",
      providerId: "google.com",
    }));
    const { MyCarService } = await import("../src/service.js");
    const service = new MyCarService({
      api: dir.api as never,
      sessions: dir.sessions,
      loginBrowserImpl,
    });
    const result = await service.authLogin({});
    expect(loginBrowserImpl).toHaveBeenCalledOnce();
    expect(result.providerId).toBe("google.com");
    expect(dir.sessions.load()?.uid).toBe(TEST_UID);
  });

  it("supports credentials login through the injected implementation", async () => {
    const dir = makeService({ authenticated: false });
    const loginCredentialsImpl = vi.fn(async (): Promise<LoginProfile> => ({
      uid: TEST_UID,
      email: "driver@example.com",
      providerId: "password",
    }));
    const { MyCarService } = await import("../src/service.js");
    const service = new MyCarService({
      api: dir.api as never,
      sessions: dir.sessions,
      loginCredentialsImpl,
    });
    const result = await service.authLogin({ method: "credentials", email: "driver@example.com", password: "secret" });
    expect(loginCredentialsImpl).toHaveBeenCalledWith("driver@example.com", "secret", { createAccount: false });
    expect(result.authenticated).toBe(true);
  });

  it("returns profile info without tokens or uid", async () => {
    const { service } = makeService();
    const me = await service.authMe();
    expect(me.carsCount).toBe(1);
    expect(JSON.stringify(me)).not.toContain(TEST_UID);
    expect(JSON.stringify(me)).not.toContain("secret");
  });

  it("logout removes the local session", () => {
    const { service, sessions } = makeService();
    service.authLogout();
    expect(sessions.load()).toBeNull();
  });
});

describe("cars", () => {
  it("lists cars with computed odometer and active flag", async () => {
    const { service } = makeService();
    const result = await service.carsList();
    const cars = result.cars as Array<Record<string, unknown>>;
    expect(cars).toHaveLength(1);
    expect(cars[0].lastProbeg).toBe(120000);
    expect(cars[0].active).toBe(true);
  });

  it("gets a car card and rejects an unknown car", async () => {
    const { service } = makeService();
    const card = await service.carGet();
    expect((card.car as Record<string, unknown>).mark).toBe("LADA (ВАЗ)");
    expect(card.odometer).toEqual({ lastProbeg: 120000, lastHours: null, lastProbegGasoline: null });
    await expect(service.carGet(999)).rejects.toThrow(/not found/i);
  });

  it("creates a car, makes it active and records it", async () => {
    const { service, api } = makeService();
    const result = await service.carCreate({ mark: "Toyota", model: "Corolla", year: 2018 });
    const car = result.car as Record<string, unknown>;
    expect(car.mark).toBe("Toyota");
    expect(car.year).toBe("2018");
    expect(car.fuel).toBe("gasoline");
    expect(api.state.CarsData).toHaveLength(2);
    expect(service.authStatus().activeCarId).toBe(car.id);
  });

  it("requires mark and validates fuel/way", async () => {
    const { service } = makeService();
    await expect(service.carCreate({ mark: "  " })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.carCreate({ mark: "X", fuel: "steam" })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.carCreate({ mark: "X", way: "mi" })).resolves.toBeTruthy();
  });

  it("selects another car and uses it for subsequent calls", async () => {
    const { service, api } = makeService();
    api.state.CarsData.push({
      car: { id: 222, mark: "GAZ", way: "km" },
      events: [],
      tasks: [],
    });
    await expect(service.carGet()).rejects.toThrow(/Multiple cars/);
    await service.carSelect(222);
    const card = await service.carGet();
    expect((card.car as Record<string, unknown>).id).toBe(222);
    expect(((await service.carsList()).activeCarId as number)).toBe(222);
    await expect(service.carSelect(333)).rejects.toThrow(/not found/i);
  });

  it("updates a car and creates an odometer event when probeg grows", async () => {
    const { service, api } = makeService();
    const result = await service.carUpdate({ name: "Дача", probeg: 121000, oil: true, tank: false });
    expect((result.car as Record<string, unknown>).name).toBe("Дача");
    expect((result.createdEvents as unknown[]).length).toBe(1);
    expect((result.odometer as Record<string, unknown>).lastProbeg).toBe(121000);
    const car = api.state.CarsData[0].car;
    expect(car.name).toBe("Дача");
    expect(car.oil).toEqual(["on"]);
    expect(car.tank).toEqual([]);
    expect(api.state.CarsData[0].events.some((e) => e.event === "probeg" && e.probeg === "121000")).toBe(true);
  });

  it("does not create an event when probeg is unchanged", async () => {
    const { service, api } = makeService();
    const before = api.state.CarsData[0].events.length;
    const result = await service.carUpdate({ probeg: 120000 });
    expect((result.createdEvents as unknown[]).length).toBe(0);
    expect(api.state.CarsData[0].events.length).toBe(before);
  });

  it("rejects odometer rollback on car update unless forced", async () => {
    const { service } = makeService();
    await expect(service.carUpdate({ probeg: 119000 })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.carUpdate({ probeg: 119000, force: true })).resolves.toBeTruthy();
  });

  it("validates start_date and new_probeg_date", async () => {
    const { service } = makeService();
    await expect(service.carUpdate({ start_date: "10.04.2021" })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.carUpdate({ new_probeg_date: "not-a-date" })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.carUpdate({ start_date: "2021-04-10", new_probeg_date: "2025-01-01" })).resolves.toBeTruthy();
  });

  it("archives and restores a car", async () => {
    const { service, api } = makeService();
    await service.carArchive(CAR_ID, true);
    expect(api.state.CarsData[0].car.archive).toBe(true);
    await service.carArchive(CAR_ID, false);
    expect(api.state.CarsData[0].car.archive).toBe(false);
  });

  it("requires confirm=true to delete a car and writes a backup", async () => {
    const { service, api } = makeService();
    await expect(service.carDelete(CAR_ID, false)).rejects.toBeInstanceOf(ValidationError);
    const result = await service.carDelete(CAR_ID, true);
    expect(result.deleted).toBe(true);
    expect(api.state.CarsData).toHaveLength(0);
    const backupPath = String(result.backupPath);
    expect(fs.existsSync(backupPath)).toBe(true);
    const backup = JSON.parse(fs.readFileSync(backupPath, "utf8")) as {
      CarsData: unknown[];
      Settings: Record<string, unknown>;
    };
    expect(backup.CarsData).toHaveLength(1);
    expect(backup.Settings.disk).toBeUndefined();
    expect(backup.Settings.token).toBeUndefined();
    expect(JSON.stringify(backup)).not.toContain(TEST_UID);
  });
});

describe("events", () => {
  it("adds a fuel event, computes wallet and odometer", async () => {
    const { service, api } = makeService();
    const result = await service.eventAdd({
      event: "fuel",
      date: "2026-12-15T18:30",
      volume: 35,
      price: 60,
      probeg: 120450,
      full: true,
      adress: "АЗС",
    });
    const event = result.event as MyCarEvent;
    expect(event.event).toBe("fuel");
    expect(event.type).toBe("gasoline");
    expect(event.mark).toBe("АИ-95");
    expect(event.wallet).toBe("2100");
    expect(event.price).toBe("60");
    expect(event.full).toEqual(["on"]);
    expect(event.probeg).toBe("120450");
    expect((result.odometer as Record<string, unknown>).lastProbeg).toBe(120450);
    expect(api.state.CarsData[0].events.length).toBe(2);
  });

  it("computes price from wallet when price is omitted", async () => {
    const { service } = makeService();
    const result = await service.eventAdd({
      event: "fuel",
      date: "2026-12-15T18:30",
      volume: 40,
      wallet: 2400,
      probeg: 120450,
    });
    const event = result.event as MyCarEvent;
    expect(event.price).toBe("60");
    expect(event.wallet).toBe("2400");
  });

  it("rejects inconsistent wallet, missing volume or missing money", async () => {
    const { service } = makeService();
    const base = { event: "fuel", date: "2026-12-15T18:30", probeg: 120450 };
    await expect(service.eventAdd({ ...base, volume: 35, price: 60, wallet: 100 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(service.eventAdd({ ...base, price: 60 })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.eventAdd({ ...base, volume: 35 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects a fuel event with a lower odometer", async () => {
    const { service } = makeService();
    await expect(
      service.eventAdd({ event: "fuel", date: "2026-12-15T18:30", volume: 10, price: 60, probeg: 119000 }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects future dates unless forced", async () => {
    const { service } = makeService();
    await expect(
      service.eventAdd({ event: "probeg", date: "2099-01-01T10:00", probeg: 121000 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.eventAdd({ event: "probeg", date: "2099-01-01T10:00", probeg: 121000, force: true }),
    ).resolves.toBeTruthy();
  });

  it("adds oil events only when oil tracking is enabled", async () => {
    const { service, api } = makeService();
    await expect(
      service.eventAdd({ event: "oil", date: "2026-12-15T18:30", volume: 4, price: 500, probeg: 120450 }),
    ).resolves.toBeTruthy();
    api.state.CarsData[0].car.oil = [];
    await expect(
      service.eventAdd({ event: "oil", date: "2026-12-16T18:30", volume: 4, price: 500, probeg: 120460 }),
    ).rejects.toThrow(/Oil tracking is disabled/);
  });

  it("adds other expenses and income", async () => {
    const { service } = makeService();
    const expense = await service.eventAdd({
      event: "other",
      date: "2026-12-15T12:00",
      name: "Мойка",
      wallet: 500,
    });
    expect((expense.event as MyCarEvent).profit).toBe(false);
    const income = await service.eventAdd({
      event: "other",
      date: "2026-12-15T13:00",
      name: "Подработка",
      wallet: 1000,
      profit: true,
    });
    expect((income.event as MyCarEvent).profit).toBe("true");
    await expect(service.eventAdd({ event: "other", name: "X" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("adds a service event and sums detail lines into wallet", async () => {
    const { service } = makeService();
    const result = await service.eventAdd({
      event: "service",
      date: "2026-12-15T12:00",
      type: "ТО",
      name: "Замена масла",
      probeg: 120500,
      detailes: [
        { n: "Замена масла", p: 1500, e: "work" },
        { n: "Фильтр", p: 450, q: 2, u: "pcs" },
      ],
    });
    const event = result.event as MyCarEvent;
    expect(event.wallet).toBe("2400");
    expect(event.detailes).toHaveLength(2);
    expect(event.detailes?.[0].e).toBe("work");
    await expect(
      service.eventAdd({ event: "service", date: "2026-12-15T12:00", type: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("adds tank and probeg events", async () => {
    const { service } = makeService();
    const tank = await service.eventAdd({
      event: "tank",
      date: "2026-12-15T12:00",
      type: "gasoline",
      probeg: 120400,
    });
    expect((tank.event as MyCarEvent).type).toBe("gasoline");
    await expect(
      service.eventAdd({ event: "tank", date: "2026-12-15T12:00", type: "water", probeg: 120400 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(service.eventAdd({ event: "probeg", date: "2026-12-16T12:00" })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("lists, filters and paginates events", async () => {
    const { service } = makeService();
    await service.eventAdd({ event: "fuel", date: "2026-12-15T18:30", volume: 35, price: 60, probeg: 120450 });
    await service.eventAdd({ event: "other", date: "2026-12-16T12:00", name: "Мойка", wallet: 500 });
    const all = await service.eventsList();
    expect(all.total).toBe(3);
    expect((all.events as MyCarEvent[])[0].event).toBe("other");
    const fuel = await service.eventsList(undefined, { event: "fuel" });
    expect(fuel.total).toBe(1);
    const page = await service.eventsList(undefined, { limit: 1, offset: 1 });
    expect((page.events as MyCarEvent[]).length).toBe(1);
    expect(page.limit).toBe(1);
  });

  it("gets and updates an event", async () => {
    const { service } = makeService();
    const added = await service.eventAdd({
      event: "other",
      date: "2026-12-15T12:00",
      name: "Мойка",
      wallet: 500,
    });
    const id = (added.event as MyCarEvent).id;
    const fetched = await service.eventGet(id);
    expect((fetched.event as MyCarEvent).name).toBe("Мойка");
    const updated = await service.eventUpdate(id, { name: "Мойка и пылесос", wallet: 700, profit: true });
    expect((updated.event as MyCarEvent).name).toBe("Мойка и пылесос");
    expect((updated.event as MyCarEvent).wallet).toBe("700");
    expect((updated.event as MyCarEvent).profit).toBe("true");
    await expect(service.eventUpdate(999999, { name: "x" })).rejects.toThrow(/not found/i);
  });

  it("deletes an event and cleans detail references", async () => {
    const { service, api } = makeService();
    const detail = await service.detailAdd({ type: "Фильтр", name: "Масляный фильтр", date: "2026-12-10" });
    const detailId = (detail.detail as MyCarEvent).id;
    await service.eventAdd({
      event: "service",
      date: "2026-12-15T12:00",
      type: "ТО",
      wallet: 1000,
      detailes: [{ n: "Фильтр", f: detailId }],
    });
    await expect(service.eventDelete(detailId)).rejects.toBeInstanceOf(ValidationError);
    const removed = await service.eventDelete(detailId, undefined, true);
    expect(removed.deleted).toBe(true);
    const serviceEvent = api.state.CarsData[0].events.find((e) => e.event === "service");
    expect(serviceEvent?.detailes).toEqual([]);
    await expect(service.eventDelete(detailId, undefined, true)).rejects.toThrow(/not found/i);
  });
});

describe("reminders", () => {
  it("adds a service reminder with date and validates required fields", async () => {
    const { service } = makeService();
    const result = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Замена масла",
      date: "2027-06-19T10:00",
    });
    const task = result.reminder as MyCarTask;
    expect(task.event).toBe("service");
    expect(task.done).toBe(false);
    expect(task.task_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(task.task_probeg).toBe("120000");
    await expect(service.reminderAdd({ event: "service", name: "Без типа", date: "2027-01-01T10:00" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(service.reminderAdd({ event: "other", name: "Без триггера" })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("adds an other reminder with time repeat and computes run-based probeg", async () => {
    const { service } = makeService();
    const result = await service.reminderAdd({
      event: "other",
      name: "ОСАГО",
      date: "2027-06-01T09:00",
      time: "1year",
      run: 10000,
      task_date: "2026-12-19",
    });
    const task = result.reminder as MyCarTask;
    expect(task.time).toBe("1year");
    expect(task.probeg).toBe("130000");
    expect(task.run).toBe("10000");
    await expect(
      service.reminderAdd({ event: "other", name: "X", date: "2027-01-01T10:00", time: "0day" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("reschedules a repeating reminder on completion", async () => {
    const { service } = makeService();
    const added = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Замена масла",
      date: "2026-12-01T10:00",
      time: "1year",
      run: 10000,
      task_date: "2026-12-01",
    });
    const id = (added.reminder as MyCarTask).id;
    const completed = await service.reminderComplete(id, { date: "2026-12-19", probeg: 121000 });
    const task = completed.reminder as MyCarTask;
    expect(task.done).toBe(false);
    expect(task.task_date).toBe("2026-12-19");
    expect(task.task_probeg).toBe(121000);
    expect(task.probeg).toBe(131000);
    expect(task.date).toBe("2027-12-19T10:00");
    expect(completed.suggestedEvent).toBe("service");
  });

  it("marks a one-shot reminder as done with a timestamp", async () => {
    const { service } = makeService();
    const added = await service.reminderAdd({
      event: "other",
      name: "Продлить страховку",
      date: "2026-12-20T09:00",
    });
    const id = (added.reminder as MyCarTask).id;
    const completed = await service.reminderComplete(id);
    const task = completed.reminder as MyCarTask;
    expect(task.done).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(task.task_probeg).toBe(120000);
  });

  it("updates, lists and deletes reminders", async () => {
    const { service } = makeService();
    const added = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Замена масла",
      date: "2027-06-19T10:00",
    });
    const id = (added.reminder as MyCarTask).id;
    const updated = await service.reminderUpdate(id, { name: "Замена масла и фильтра", run: 5000 });
    expect((updated.reminder as MyCarTask).name).toBe("Замена масла и фильтра");
    expect((updated.reminder as MyCarTask).probeg).toBe("125000");
    const list = await service.remindersList();
    expect(list.total).toBe(1);
    await expect(service.reminderDelete(id)).rejects.toBeInstanceOf(ValidationError);
    await service.reminderDelete(id, undefined, true);
    const empty = await service.remindersList();
    expect(empty.total).toBe(0);
    await expect(service.reminderUpdate(id, { name: "x" })).rejects.toThrow(/not found/i);
  });
});

describe("details and stock", () => {
  it("adds a detail with an automatic install history entry", async () => {
    const { service } = makeService();
    const result = await service.detailAdd({
      type: "Фильтр",
      name: "Масляный фильтр",
      date: "2026-12-10",
      p: 450,
      q: 1,
      u: "pcs",
      m: "MANN",
    });
    const detail = result.detail as MyCarEvent;
    expect(detail.event).toBe("detail");
    expect(detail.history).toEqual([{ event: "install", date: "2026-12-10", probeg: "120000" }]);
    expect(detail.m).toBe("MANN");
  });

  it("supports tires with a season and installed=false", async () => {
    const { service } = makeService();
    const result = await service.detailAdd({
      type: "Шины",
      name: "Nokian",
      date: "2026-12-10",
      season: "winter",
      installed: false,
    });
    const detail = result.detail as MyCarEvent;
    expect(detail.type).toBe("Tires");
    expect(detail.season).toBe("winter");
    expect(detail.history).toEqual([]);
    await expect(
      service.detailAdd({ type: "Шины", name: "X", date: "2026-12-10", season: "spring" as never }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("follows detail install/remove/archive and lists installed flag", async () => {
    const { service } = makeService();
    const added = await service.detailAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-10" });
    const id = (added.detail as MyCarEvent).id;
    await service.detailFollow(id, { action: "remove", date: "2026-12-12", probeg: 120300 });
    let list = await service.detailsList();
    let details = list.details as Array<MyCarEvent & { installed: boolean }>;
    expect(details[0].installed).toBe(false);
    expect(details[0].history).toHaveLength(2);
    await service.detailFollow(id, { action: "install", date: "2026-12-13", probeg: 120350 });
    await service.detailFollow(id, { action: "archive" });
    list = await service.detailsList(undefined, false);
    expect(list.total).toBe(0);
    list = await service.detailsList();
    details = list.details as Array<MyCarEvent & { installed: boolean }>;
    expect(details[0].installed).toBe(true);
    expect(details[0].archived).toBe(true);
    await service.detailFollow(id, { action: "unarchive" });
  });

  it("updates and deletes a detail", async () => {
    const { service } = makeService();
    const added = await service.detailAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-10" });
    const id = (added.detail as MyCarEvent).id;
    const updated = await service.detailUpdate(id, { name: "Фильтр салона", p: 600, archive: true });
    expect((updated.detail as MyCarEvent).name).toBe("Фильтр салона");
    expect((updated.detail as MyCarEvent).p).toBe("600");
    expect((updated.detail as MyCarEvent).archive).toBe(true);
    await expect(service.detailDelete(id)).rejects.toBeInstanceOf(ValidationError);
    await service.detailDelete(id, undefined, true);
    await expect(service.detailDelete(id, undefined, true)).rejects.toThrow(/not found/i);
  });

  it("manages stock items", async () => {
    const { service } = makeService();
    const added = await service.stockAdd({ type: "Тормозная система", name: "Колодки", p: 3200, q: 1, date: "2026-12-19" });
    const item = added.item as Record<string, unknown>;
    expect(item.event).toBe("stock");
    expect(item.car).toEqual(["stock"]);
    const list = await service.stockList();
    expect(list.total).toBe(1);
    const updated = await service.stockUpdate(Number(item.id), { q: 2, s: 6400 });
    expect((updated.item as Record<string, unknown>).q).toBe("2");
    await expect(service.stockDelete(Number(item.id))).rejects.toBeInstanceOf(ValidationError);
    await service.stockDelete(Number(item.id), true);
    expect((await service.stockList()).total).toBe(0);
    await expect(service.stockDelete(Number(item.id), true)).rejects.toThrow(/not found/i);
  });
});

describe("notes", () => {
  it("creates, updates, searches, tags and deletes notes", async () => {
    const { service } = makeService();
    const created = await service.noteSave({ name: "Регламент ТО", note: "Масло каждые 10 000 км", tags: ["ТО"] });
    const note = created.note as Record<string, unknown>;
    expect(created.saved).toBe(true);
    expect(note.archive).toBe("");
    const updated = await service.noteSave({ id: String(note.id), note: "Масло каждые 10 000 км или раз в год", archive: true });
    expect((updated.note as Record<string, unknown>).archive).toBe(true);
    let list = await service.notesList();
    expect(list.total).toBe(0);
    list = await service.notesList({ includeArchived: true, query: "масло", tag: "то" });
    expect(list.total).toBe(1);
    list = await service.notesList({ includeArchived: true, query: "тормоза" });
    expect(list.total).toBe(0);
    await expect(service.noteDelete(String(note.id))).rejects.toBeInstanceOf(ValidationError);
    await service.noteDelete(String(note.id), true);
    await expect(service.noteDelete(String(note.id), true)).rejects.toThrow(/not found/i);
    await expect(service.noteSave({ name: "", note: "" })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("settings and export", () => {
  it("reads and validates settings", async () => {
    const { service } = makeService();
    const settings = await service.settingsGet();
    expect((settings.app as Record<string, unknown>).lang).toBe("ru");
    await expect(service.settingsUpdate({ units: "Mars" })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.settingsUpdate({ lang: "xx" })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.settingsUpdate({ wallet_fract: 9 })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.settingsUpdate({ symbol: " " })).rejects.toBeInstanceOf(ValidationError);
  });

  it("updates settings flags and values", async () => {
    const { service, api } = makeService();
    const result = await service.settingsUpdate({
      lang: "en",
      symbol: "$",
      units: "US",
      wallet_fract: 3,
      date_form: "YYYY-MM-DD",
      price: false,
      hideData: true,
      fuelMarks: "АИ-100, АИ-98",
    });
    expect(result.updated).toBe(true);
    const app = api.state.Settings.app;
    expect(app.lang).toBe("en");
    expect(app.symbol).toBe("$");
    expect(app.units).toBe("US");
    expect(app.wallet_fract).toBe("3");
    expect(app.price).toEqual([]);
    expect(app.hideData).toBe(true);
    expect(app.fuelMarks).toBe("АИ-100, АИ-98");
  });

  it("exports a sanitized state and writes a backup file", async () => {
    const { service } = makeService();
    const result = await service.exportData();
    const backupPath = String(result.backupPath);
    expect(fs.existsSync(backupPath)).toBe(true);
    const text = fs.readFileSync(backupPath, "utf8");
    expect(text).not.toContain("google-secret");
    expect(text).not.toContain("yandex-secret");
    expect(text).not.toContain("fcm-secret");
    expect(text).not.toContain(TEST_UID);
    expect(JSON.stringify(result.data)).not.toContain(TEST_UID);
    expect(result.summary).toEqual({ cars: 1, events: 1, reminders: 0, stock: 0, notes: 0 });
  });
});

describe("save conflict handling", () => {
  it("retries with fresh state when the server timestamp changes", async () => {
    const api = new FakeApi();
    api.conflictOnce = true;
    const { service } = makeService({ api });
    const result = await service.noteSave({ name: "Заметка", note: "Текст" });
    expect(result.saved).toBe(true);
    expect(api.saveCalls).toBe(1);
    expect(api.getStateCalls).toBe(2);
  });

  it("propagates save failures after retries are exhausted", async () => {
    const api = new FakeApi();
    api.failSaves = 5;
    const { service } = makeService({ api });
    await expect(service.noteSave({ name: "Заметка", note: "Текст" })).rejects.toBeInstanceOf(MyCarError);
    expect(api.saveCalls).toBe(0);
  });

  it("does not touch the server on read-only errors", async () => {
    const api = new FakeApi(makeState());
    const { service } = makeService({ api });
    api.state.CarsData[0].tasks = [];
    const before = api.saveCalls;
    await service.carsList();
    expect(api.saveCalls).toBe(before);
  });
});
