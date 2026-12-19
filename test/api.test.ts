import { describe, expect, it, vi } from "vitest";
import { MyCarApi } from "../src/api.js";
import { ApiError, NotFoundError, ValidationError } from "../src/errors.js";
import { TEST_UID, makeState } from "./helpers.js";

type FetchCall = { url: string; body: string };

function mockFetch(handler: (call: FetchCall, index: number) => Response | Promise<Response>): {
  fetchImpl: typeof fetch;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), body: String(init?.body ?? "") };
    calls.push(call);
    return handler(call, calls.length - 1);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe("MyCarApi", () => {
  it("reads state from get.php with a form-encoded uid", async () => {
    const state = makeState();
    const { fetchImpl, calls } = mockFetch(() => new Response(JSON.stringify(state), { status: 200 }));
    const api = new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl });
    const result = await api.getState(TEST_UID);
    expect(result.CarsData[0].car.id).toBe(1734567890123);
    expect(calls[0].url).toBe("https://example.test/db/get.php");
    expect(calls[0].body).toBe(`uid=${TEST_UID}`);
  });

  it("maps a '0' response to NotFoundError", async () => {
    const { fetchImpl } = mockFetch(() => new Response("0", { status: 200 }));
    const api = new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl });
    await expect(api.getState(TEST_UID)).rejects.toBeInstanceOf(NotFoundError);
    await expect(api.getDate(TEST_UID)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("returns the raw server date", async () => {
    const { fetchImpl, calls } = mockFetch(() => new Response("1797677999000", { status: 200 }));
    const api = new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl });
    expect(await api.getDate(TEST_UID)).toBe("1797677999000");
    expect(calls[0].body).toBe(`uid=${TEST_UID}&date=true`);
  });

  it("rejects invalid JSON and HTTP errors", async () => {
    const invalid = mockFetch(() => new Response("not-json", { status: 200 }));
    await expect(
      new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl: invalid.fetchImpl }).getState(TEST_UID),
    ).rejects.toBeInstanceOf(ValidationError);

    const failed = mockFetch(() => new Response("server error", { status: 500 }));
    await expect(
      new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl: failed.fetchImpl }).getState(TEST_UID),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("wraps network failures and timeouts into ApiError", async () => {
    const failing = (async () => {
      throw new Error("ECONNRESET");
    }) as typeof fetch;
    await expect(
      new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl: failing }).getState(TEST_UID),
    ).rejects.toThrow(/ECONNRESET/);

    const hanging = ((_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      })) as typeof fetch;
    await expect(
      new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl: hanging, timeoutMs: 10 }).getState(TEST_UID),
    ).rejects.toThrow(/timed out/);
  });

  it("saves the full blob and then sends the touch request", async () => {
    const { fetchImpl, calls } = mockFetch(() => new Response("200", { status: 200 }));
    const api = new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl });
    const state = makeState();
    await api.saveState(TEST_UID, state);
    expect(calls).toHaveLength(2);
    const first = new URLSearchParams(calls[0].body);
    expect(calls[0].url).toBe("https://example.test/db/set.php");
    expect(first.get("uid")).toBe(TEST_UID);
    expect(JSON.parse(first.get("CarsData") ?? "[]")).toHaveLength(1);
    expect(first.get("Stock")).toBe("[]");
    expect(first.get("Notes")).toBe("[]");
    expect(JSON.parse(first.get("Settings") ?? "{}").app.lang).toBe("ru");
    expect(first.get("date")).toMatch(/^\d{13}$/);

    const second = new URLSearchParams(calls[1].body);
    expect(second.get("uid")).toBe(TEST_UID);
    expect(second.get("date")).toBe(first.get("date"));
    expect(second.get("CarsData")).toBeNull();
  });

  it("fails when the full save is rejected", async () => {
    const { fetchImpl } = mockFetch(() => new Response("0", { status: 200 }));
    const api = new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl });
    await expect(api.saveState(TEST_UID, makeState())).rejects.toThrow(/rejected the save/);
  });

  it("does not fail the save when only the touch request fails", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const { fetchImpl, calls } = mockFetch((_call, index) =>
      index === 0 ? new Response("200", { status: 200 }) : new Response("0", { status: 200 }),
    );
    const api = new MyCarApi({ baseUrl: "https://example.test/db", fetchImpl });
    await expect(api.saveState(TEST_UID, makeState())).resolves.toBeUndefined();
    expect(calls).toHaveLength(2);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("touch"));
    stderr.mockRestore();
  });
});
