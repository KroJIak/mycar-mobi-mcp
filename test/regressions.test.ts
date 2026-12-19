import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { LoginProfile } from "../src/auth.js";
import { ValidationError } from "../src/errors.js";
import { MyCarService } from "../src/service.js";
import type { MyCarEvent, MyCarTask, StockItem } from "../src/types.js";
import { CAR_ID, TEST_UID, makeService } from "./helpers.js";

describe("reminder fixes", () => {
  it("recomputes run from probeg on update and rejects conflicting probeg/run", async () => {
    const { service } = makeService();
    const added = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Замена масла",
      date: "2027-06-19T10:00",
      run: 10000,
      task_probeg: 120000,
    });
    const id = (added.reminder as MyCarTask).id;
    const updated = await service.reminderUpdate(id, { probeg: 140000 });
    expect((updated.reminder as MyCarTask).probeg).toBe("140000");
    expect((updated.reminder as MyCarTask).run).toBe("20000");
    await expect(service.reminderUpdate(id, { probeg: 119000 })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.reminderUpdate(id, { probeg: 150000, run: 1000 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("handles run=0 on reminder update and never leaves a reminder without a trigger", async () => {
    const { service } = makeService();
    const added = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Замена масла",
      date: "2027-06-19T10:00",
      run: 10000,
      task_probeg: 120000,
    });
    const id = (added.reminder as MyCarTask).id;
    await expect(service.reminderUpdate(id, { probeg: 100000, run: 0 })).rejects.toBeInstanceOf(ValidationError);
    const disabled = await service.reminderUpdate(id, { run: 0 });
    expect((disabled.reminder as MyCarTask).run).toBeUndefined();
    expect((disabled.reminder as MyCarTask).probeg).toBeUndefined();
    expect((disabled.reminder as MyCarTask).date).toBe("2027-06-19T10:00");

    const runOnly = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Только пробег",
      run: 5000,
      task_probeg: 120000,
    });
    const runOnlyId = (runOnly.reminder as MyCarTask).id;
    await expect(service.reminderUpdate(runOnlyId, { run: 0 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("requires positive numeric thresholds for fuel, gas and tank triggers", async () => {
    const { service } = makeService();
    await expect(
      service.reminderAdd({ event: "other", name: "Топливо", fuel_volume: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.reminderAdd({ event: "other", name: "Газ", probeg_gasoline: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    const tank = await service.reminderAdd({ event: "other", name: "Бак", tank_volume: 40 });
    expect((tank.reminder as MyCarTask).tank_volume).toBe("40");
  });

  it("accepts a run_hours-only reminder and reschedules it on completion", async () => {
    const { service } = makeService();
    const added = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Замена ремня ГРМ",
      run_hours: 250,
    });
    const task = added.reminder as MyCarTask;
    expect(task.run_hours).toBe("250");
    expect(task.hours).toBe("250");
    const completed = await service.reminderComplete(task.id, { hours: 1500 });
    const next = completed.reminder as MyCarTask;
    expect(next.done).toBe(false);
    expect(next.task_hours).toBe(1500);
    expect(next.hours).toBe(1750);
  });

  it("preserves the time of day when repeating by date", async () => {
    const { service } = makeService();
    const added = await service.reminderAdd({
      event: "other",
      name: "ОСАГО",
      date: "2026-12-01T09:45",
      time: "1year",
    });
    const task = added.reminder as MyCarTask;
    const completed = await service.reminderComplete(task.id, { date: "2026-12-19" });
    expect((completed.reminder as MyCarTask).date).toBe("2027-12-19T09:45");
  });
});

describe("auth fixes", () => {
  it("saves a session and initializes an empty blob for a freshly created password account", async () => {
    const freshUid = "newUid1234567890abcdef";
    const { api, sessions } = makeService({ authenticated: false });
    const loginCredentialsImpl = vi.fn(async (): Promise<LoginProfile> => ({
      uid: freshUid,
      email: "new@example.com",
      providerId: "password",
    }));
    const service = new MyCarService({
      api: api as never,
      sessions,
      loginCredentialsImpl,
    });
    const result = await service.authLogin({
      method: "credentials",
      email: "new@example.com",
      password: "secret123",
      createAccount: true,
    });
    expect(result.authenticated).toBe(true);
    expect(sessions.load()?.uid).toBe(freshUid);
    expect(api.saveCalls).toBe(1);
    expect(api.state.CarsData).toEqual([]);
    expect(api.state.Settings.app.units).toBe("Europe");
    expect(api.state.Settings.user?.email).toBe("new@example.com");
    const created = await service.carCreate({ mark: "LADA", model: "Largus" });
    expect(created.created).toBe(true);
    const me = await service.authMe();
    expect(me.carsCount).toBe(1);
  });

  it("still rejects an unknown uid when createAccount is not set", async () => {
    const freshUid = "newUid1234567890abcdef";
    const { api, sessions } = makeService({ authenticated: false });
    const loginCredentialsImpl = vi.fn(async (): Promise<LoginProfile> => ({ uid: freshUid, providerId: "password" }));
    const service = new MyCarService({ api: api as never, sessions, loginCredentialsImpl });
    await expect(
      service.authLogin({ method: "credentials", email: "new@example.com", password: "secret123" }),
    ).rejects.toThrow(/not found/i);
    expect(sessions.load()).toBeNull();
  });
});

describe("event update fixes", () => {
  it("allows correcting the odometer of the latest event without force", async () => {
    const { service } = makeService();
    const added = await service.eventAdd({
      event: "fuel",
      date: "2026-12-15T18:30",
      volume: 35,
      price: 60,
      probeg: 120450,
    });
    const id = (added.event as MyCarEvent).id;
    const fixed = await service.eventUpdate(id, { probeg: 120400 });
    expect((fixed.event as MyCarEvent).probeg).toBe("120400");
    expect((fixed.odometer as Record<string, unknown>).lastProbeg).toBe(120400);
    await expect(service.eventUpdate(id, { probeg: 119000 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("validates fuel type and reconciles price, wallet and volume", async () => {
    const { service } = makeService();
    const added = await service.eventAdd({
      event: "fuel",
      date: "2026-12-15T18:30",
      volume: 35,
      price: 60,
      probeg: 120450,
    });
    const id = (added.event as MyCarEvent).id;
    await expect(service.eventUpdate(id, { type: "water" })).rejects.toBeInstanceOf(ValidationError);
    const walletOnly = await service.eventUpdate(id, { wallet: 1750 });
    expect((walletOnly.event as MyCarEvent).price).toBe("50");
    expect((walletOnly.event as MyCarEvent).wallet).toBe("1750");
    const priceOnly = await service.eventUpdate(id, { price: 62 });
    expect((priceOnly.event as MyCarEvent).wallet).toBe("2170");
    const volumeOnly = await service.eventUpdate(id, { volume: 10 });
    expect((volumeOnly.event as MyCarEvent).wallet).toBe("620");
    await expect(service.eventUpdate(id, { price: 70, wallet: 100 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects detailes on non-service events", async () => {
    const { service } = makeService();
    const added = await service.eventAdd({ event: "other", date: "2026-12-15T12:00", name: "Мойка", wallet: 500 });
    await expect(
      service.eventUpdate((added.event as MyCarEvent).id, { detailes: [{ n: "Фильтр" }] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("derives fuel volume from price and wallet", async () => {
    const { service } = makeService();
    const result = await service.eventAdd({
      event: "fuel",
      date: "2026-12-15T18:30",
      price: 60,
      wallet: 2100,
      probeg: 120450,
    });
    expect((result.event as MyCarEvent).volume).toBe("35");
  });
});

describe("car fixes", () => {
  it("rejects an engine-hours rollback unless forced", async () => {
    const { service } = makeService();
    await service.carUpdate({ hours: 500 });
    await expect(service.carUpdate({ hours: 100 })).rejects.toBeInstanceOf(ValidationError);
    const forced = await service.carUpdate({ hours: 100, force: true });
    expect((forced.car as Record<string, unknown>).hours).toBe("100");
    expect((forced.odometer as Record<string, unknown>).lastHours).toBe(500);
  });

  it("marks the active car consistently when several cars exist", async () => {
    const { service, api } = makeService();
    api.state.CarsData.push({ car: { id: 222, mark: "GAZ", way: "km" }, events: [], tasks: [] });
    const ambiguous = await service.carsList();
    const cars = ambiguous.cars as Array<Record<string, unknown>>;
    expect(cars.every((car) => car.active === false)).toBe(true);
    expect(ambiguous.ambiguous).toBe(true);
    expect(ambiguous.activeCarId).toBeNull();
    await service.carSelect(222);
    const selected = await service.carsList();
    const carsAfter = selected.cars as Array<Record<string, unknown>>;
    expect(carsAfter.find((car) => car.id === 222)?.active).toBe(true);
    expect(carsAfter.find((car) => car.id === CAR_ID)?.active).toBe(false);
    expect(selected.ambiguous).toBe(false);
  });
});

describe("details and stock fixes", () => {
  it("validates detail update fields and resource attributes", async () => {
    const { service } = makeService();
    const added = await service.detailAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-10" });
    const id = (added.detail as MyCarEvent).id;
    await expect(service.detailUpdate(id, { date: "not-a-date" })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.detailUpdate(id, { season: "spring" })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.detailUpdate(id, { type: "  " })).rejects.toBeInstanceOf(ValidationError);
    const tires = await service.detailUpdate(id, {
      type: "Шины",
      probegEnd0: 50000,
      dateEnd0: "2029-12-10",
      hoursEnd: 2000,
    });
    const detail = tires.detail as MyCarEvent;
    expect(detail.type).toBe("Tires");
    expect(detail.season).toBe("all_season");
    expect(detail.probegEnd0).toBe("50000");
    expect(detail.dateEnd0).toBe("2029-12-10");
    expect(detail.hoursEnd).toBe("2000");
  });

  it("rejects negative history values", async () => {
    const { service } = makeService();
    await expect(
      service.detailAdd({
        type: "Фильтр",
        name: "Фильтр",
        date: "2026-12-10",
        history: [{ event: "install", date: "2026-12-10", probeg: -5 }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("materializes new and stock details from a service event", async () => {
    const { service, api } = makeService();
    const stockAdded = await service.stockAdd({
      type: "Тормозная система",
      name: "Колодки",
      p: 3200,
      q: 1,
      date: "2026-12-19",
    });
    const stockId = (stockAdded.item as StockItem).id;
    const newDetailId = 1734567999999;
    const result = await service.eventAdd({
      event: "service",
      date: "2026-12-15T12:00",
      type: "Ремонт",
      probeg: 120500,
      wallet: 5200,
      walletLock: true,
      detailes: [
        { n: "Замена колодок", p: 2000, e: "work" },
        { n: "Колодки", d: stockId, p: 3200, q: 1, u: "pcs" },
        { n: "Новый фильтр", f: newDetailId, type: "Фильтр", p: 500, q: 1, u: "pcs" },
      ],
    });
    expect(result.added).toBe(true);
    expect((await service.stockList()).total).toBe(0);
    const events = api.state.CarsData[0].events;
    const fromStock = events.find((event) => event.event === "detail" && event.id === stockId);
    expect(fromStock?.history).toEqual([{ event: "install", date: "2026-12-15", probeg: "120500" }]);
    expect(fromStock?.name).toBe("Колодки");
    expect(fromStock?.type).toBe("Тормозная система");
    const created = events.find((event) => event.event === "detail" && event.id === newDetailId);
    expect(created?.name).toBe("Новый фильтр");
    expect(created?.type).toBe("Фильтр");
    expect(created?.history).toHaveLength(1);
  });

  it("rejects unknown stock or installed-detail references without saving", async () => {
    const { service, api } = makeService();
    await expect(
      service.eventAdd({
        event: "service",
        date: "2026-12-15T12:00",
        type: "Ремонт",
        wallet: 100,
        detailes: [{ n: "Нет на складе", d: 999999 }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.eventAdd({
        event: "service",
        date: "2026-12-15T12:00",
        type: "Ремонт",
        wallet: 100,
        detailes: [{ n: "Нет установленной", f2: 888888 }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(api.saveCalls).toBe(0);
    expect(api.state.CarsData[0].events).toHaveLength(1);
  });

  it("cleans references after deleting a detail or stock item", async () => {
    const { service, api } = makeService();
    const stock = await service.stockAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-19" });
    const stockId = (stock.item as StockItem).id;
    const task = await service.reminderAdd({
      event: "service",
      type: "ТО",
      name: "Заменить фильтр",
      date: "2027-01-01T10:00",
      detailes: [{ n: "Фильтр", d: stockId }],
    });
    const taskId = (task.reminder as MyCarTask).id;
    await service.stockDelete(stockId, true);
    const storedTask = api.state.CarsData[0].tasks.find((item) => item.id === taskId);
    expect(storedTask?.detailes).toEqual([]);

    const detail = await service.detailAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-10" });
    const detailId = (detail.detail as MyCarEvent).id;
    await service.eventAdd({
      event: "service",
      date: "2026-12-15T12:00",
      type: "ТО",
      wallet: 1000,
      detailes: [{ n: "Фильтр", f2: detailId }],
    });
    await service.detailDelete(detailId, undefined, true);
    const serviceEvent = api.state.CarsData[0].events.find((event) => event.event === "service");
    expect(serviceEvent?.detailes).toEqual([]);
  });

  it("supports archiving a stock item through detailFollow and explains installing it", async () => {
    const { service } = makeService();
    const stock = await service.stockAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-19" });
    const stockId = (stock.item as StockItem).id;
    await service.detailFollow(stockId, { action: "archive" });
    const items = (await service.stockList()).items as StockItem[];
    expect(items[0].archive).toBe(true);
    await expect(service.detailFollow(stockId, { action: "install" })).rejects.toThrow(/stock item/i);
  });

  it("archives a stock item through detailFollow even when several cars exist and none is selected", async () => {
    const { service, api } = makeService();
    api.state.CarsData.push({ car: { id: 222, mark: "GAZ", way: "km" }, events: [], tasks: [] });
    const stock = await service.stockAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-19" });
    const stockId = (stock.item as StockItem).id;
    await service.detailFollow(stockId, { action: "archive" });
    expect(((await service.stockList()).items as StockItem[])[0].archive).toBe(true);
  });

  it("does not re-install a removed detail when an unrelated service field is edited", async () => {
    const { service, api } = makeService();
    const detailId = 1734567999111;
    const added = await service.eventAdd({
      event: "service",
      date: "2026-12-15T12:00",
      type: "ТО",
      wallet: 1000,
      detailes: [{ n: "Фильтр", f: detailId, type: "Фильтр", p: 500, q: 1 }],
    });
    const serviceId = (added.event as MyCarEvent).id;
    await service.detailFollow(detailId, { action: "remove", date: "2026-12-16", probeg: 120100 });
    const before = api.state.CarsData[0].events.find((event) => event.id === detailId)?.history;
    expect(before).toHaveLength(2);
    expect(before?.[1].event).toBe("remove");
    await service.eventUpdate(serviceId, { wallet: 1200, name: "ТО с фильтром" });
    const after = api.state.CarsData[0].events.find((event) => event.id === detailId)?.history;
    expect(after).toHaveLength(2);
    expect(after?.[1].event).toBe("remove");
  });

  it("rejects a new detail id that collides with a stock item or another car's event", async () => {
    const { service, api } = makeService();
    const stock = await service.stockAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-19" });
    const stockId = (stock.item as StockItem).id;
    await expect(
      service.eventAdd({
        event: "service",
        date: "2026-12-15T12:00",
        type: "ТО",
        wallet: 100,
        detailes: [{ n: "Конфликт", f: stockId, type: "Фильтр" }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await service.stockList()).total).toBe(1);

    api.state.CarsData.push({
      car: { id: 222, mark: "GAZ", way: "km" },
      events: [{ id: 1734567999333, event: "other", date: "2026-12-15T12:00", name: "Мойка", wallet: "500", profit: false }],
      tasks: [],
    });
    await expect(
      service.eventAdd({
        event: "service",
        date: "2026-12-15T12:00",
        type: "ТО",
        wallet: 100,
        detailes: [{ n: "Конфликт", f: 1734567999333, type: "Фильтр" }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("materializes a new tire detail with Tires type and default season", async () => {
    const { service, api } = makeService();
    const detailId = 1734567999222;
    await service.eventAdd({
      event: "service",
      date: "2026-12-15T12:00",
      type: "Шиномонтаж",
      wallet: 2000,
      detailes: [{ n: "Шины зимние", f: detailId, type: "Шины", p: 2000, q: 1 }],
    });
    const detail = api.state.CarsData[0].events.find((event) => event.id === detailId);
    expect(detail?.type).toBe("Tires");
    expect(detail?.season).toBe("all_season");
  });

  it("installs an archived stock item as a fresh active detail without stock flags", async () => {
    const { service, api } = makeService();
    const stock = await service.stockAdd({ type: "Фильтр", name: "Фильтр", date: "2026-12-19" });
    const stockId = (stock.item as StockItem).id;
    await service.stockUpdate(stockId, { archive: true });
    await service.eventAdd({
      event: "service",
      date: "2026-12-15T12:00",
      type: "ТО",
      wallet: 500,
      detailes: [{ n: "Фильтр", d: stockId, p: 500, q: 1 }],
    });
    const detail = api.state.CarsData[0].events.find((event) => event.id === stockId);
    expect(detail?.event).toBe("detail");
    expect(detail?.archive).toBeUndefined();
    expect(detail?.car).toBeUndefined();
    expect((await service.stockList()).total).toBe(0);
    const active = await service.detailsList(undefined, false);
    expect(active.total).toBe(1);
  });
});

describe("notes and sync fixes", () => {
  it("supports partial note updates, archiving and clearing fields", async () => {
    const { service } = makeService();
    const created = await service.noteSave({ name: "Регламент", note: "Масло раз в год" });
    const id = String((created.note as Record<string, unknown>).id);
    const archived = await service.noteSave({ id, archive: true });
    expect((archived.note as Record<string, unknown>).archive).toBe(true);
    expect((archived.note as Record<string, unknown>).note).toBe("Масло раз в год");
    const tagged = await service.noteSave({ id, tags: ["ТО"], archive: false });
    expect((tagged.note as Record<string, unknown>).tags).toEqual([{ id: "ТО", name: "ТО" }]);
    const cleared = await service.noteSave({ id, name: "" });
    expect((cleared.note as Record<string, unknown>).name).toBeUndefined();
    expect((cleared.note as Record<string, unknown>).note).toBe("Масло раз в год");
    await expect(service.noteSave({ id, note: "" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("sync is read-only and writes no backups", async () => {
    const { service, dir } = makeService();
    const result = await service.sync();
    expect(result.synced).toBe(true);
    expect(result.summary).toEqual({ cars: 1, events: 1, reminders: 0, stock: 0, notes: 0 });
    const backups = path.join(dir, "backups");
    expect(!fs.existsSync(backups) || fs.readdirSync(backups).length === 0).toBe(true);
  });

  it("export backup drops device ids, GDisk and tokens", async () => {
    const { service } = makeService();
    const result = await service.exportData();
    const text = fs.readFileSync(String(result.backupPath), "utf8");
    expect(text).not.toContain("folder-example");
    expect(text).not.toContain("browser-uuid-example");
    expect(text).not.toContain(TEST_UID);
    expect(text).not.toContain("google-secret");
  });
});
