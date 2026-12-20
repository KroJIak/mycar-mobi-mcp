import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BROWSER_LOGIN_DEFAULT_MS,
  buildChromeArgs,
  buildSession,
  isExpectedOrigin,
  loginDeadline,
  loginWithCredentials,
  loginWithUid,
  parseDevToolsActivePort,
  remainingBudget,
  validateUid,
} from "../src/auth.js";
import { MyCarError, ValidationError } from "../src/errors.js";
import { TEST_UID } from "./helpers.js";

function mockFirebase(status: number, payload: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(payload), { status }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("validateUid and buildSession", () => {
  it("accepts Firebase-like uids and rejects malformed values", () => {
    expect(validateUid(` ${TEST_UID} `)).toBe(TEST_UID);
    expect(validateUid("unknownUid1234567890abcdef")).toBe("unknownUid1234567890abcdef");
    expect(() => validateUid("short")).toThrow(ValidationError);
    expect(() => validateUid("has spaces inside")).toThrow(ValidationError);
    expect(() => validateUid("bad$chars$here")).toThrow(ValidationError);
    expect(() => validateUid("")).toThrow(ValidationError);
  });

  it("validates and trims profile fields in buildSession", () => {
    const session = buildSession({
      uid: ` ${TEST_UID} `,
      email: "  driver@example.com ",
      displayName: "  Test Driver ",
      providerId: " google.com ",
    });
    expect(session.uid).toBe(TEST_UID);
    expect(session.email).toBe("driver@example.com");
    expect(session.displayName).toBe("Test Driver");
    expect(session.providerId).toBe("google.com");
    expect(session.createdAt).toBe(session.updatedAt);
  });

  it("rejects a malformed uid from any login method", () => {
    expect(() => buildSession({ uid: "bad", email: "x@example.com" })).toThrow(ValidationError);
  });

  it("preserves existing profile fields when a new login has none", () => {
    const existing = buildSession({ uid: TEST_UID, email: "old@example.com", displayName: "Old" });
    const next = buildSession({ uid: TEST_UID, providerId: "uid" }, existing);
    expect(next.email).toBe("old@example.com");
    expect(next.displayName).toBe("Old");
    expect(next.providerId).toBe("uid");
    expect(next.createdAt).toBe(existing.createdAt);
  });

  it("loginWithUid validates the uid", () => {
    expect(loginWithUid(TEST_UID)).toEqual({ uid: TEST_UID, providerId: "uid" });
    expect(() => loginWithUid("bad")).toThrow(ValidationError);
  });

  it("keeps the MCP browser timeout under the 60 s client timeout", () => {
    expect(BROWSER_LOGIN_DEFAULT_MS).toBeLessThan(60_000);
    expect(BROWSER_LOGIN_DEFAULT_MS).toBeGreaterThanOrEqual(30_000);
  });

  it("computes one deadline for the whole browser login, including launch and navigation", () => {
    const now = 1_000_000;
    const deadline = loginDeadline(55_000, now);
    expect(deadline).toBe(now + 55_000);
    expect(remainingBudget(deadline, now)).toBe(55_000);
    expect(remainingBudget(deadline, now + 10_000)).toBe(45_000);
    expect(remainingBudget(deadline, now + 60_000)).toBe(250);
    expect(remainingBudget(deadline, now + 60_000, 1)).toBe(1);
    expect(remainingBudget(deadline, now + 54_000, 1)).toBe(1000);
  });

  it("launches regular Chrome with a dedicated profile and no automation flags", () => {
    const args = buildChromeArgs("/home/u/.config/mycar-mobi-mcp/chrome-profile", "https://app.mycar.mobi/");
    expect(args).toContain("--remote-debugging-port=0");
    expect(args).toContain("--user-data-dir=/home/u/.config/mycar-mobi-mcp/chrome-profile");
    expect(args).not.toContain("--enable-automation");
    expect(args).not.toContain("--headless");
    expect(args[args.length - 1]).toBe("https://app.mycar.mobi/");
  });

  it("parses the Chrome DevToolsActivePort file", () => {
    expect(parseDevToolsActivePort("41234\n/devtools/browser/abc\n")).toBe(41234);
    expect(parseDevToolsActivePort("41234")).toBe(41234);
    expect(parseDevToolsActivePort("0\n/devtools/browser/abc")).toBeNull();
    expect(parseDevToolsActivePort("")).toBeNull();
    expect(parseDevToolsActivePort("not-a-port")).toBeNull();
    expect(parseDevToolsActivePort("70000\n")).toBeNull();
  });

  it("accepts localStorage only from the expected MyCar.Mobi origin", () => {
    expect(isExpectedOrigin("https://app.mycar.mobi/", "https://app.mycar.mobi")).toBe(true);
    expect(isExpectedOrigin("https://app.mycar.mobi/car/", "https://app.mycar.mobi")).toBe(true);
    expect(isExpectedOrigin("https://accounts.google.com/o/oauth2/auth", "https://app.mycar.mobi")).toBe(false);
    expect(isExpectedOrigin("https://app.mycar.mobi.evil.example/", "https://app.mycar.mobi")).toBe(false);
    expect(isExpectedOrigin("http://app.mycar.mobi/", "https://app.mycar.mobi")).toBe(false);
    expect(isExpectedOrigin("not a url", "https://app.mycar.mobi")).toBe(false);
  });
});

describe("loginWithCredentials", () => {
  it("signs in with e-mail and password", async () => {
    const fetchMock = mockFirebase(200, { localId: TEST_UID, email: "driver@example.com" });
    vi.stubGlobal("fetch", fetchMock);
    const profile = await loginWithCredentials("driver@example.com", "secret123");
    expect(profile).toEqual({ uid: TEST_UID, email: "driver@example.com", providerId: "password" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(":signInWithPassword?key=");
    expect(JSON.parse(String(init.body))).toMatchObject({
      email: "driver@example.com",
      password: "secret123",
      returnSecureToken: true,
    });
  });

  it("maps Firebase errors to clear messages", async () => {
    vi.stubGlobal("fetch", mockFirebase(400, { error: { message: "INVALID_LOGIN_CREDENTIALS" } }));
    await expect(loginWithCredentials("driver@example.com", "wrong")).rejects.toThrow(/Wrong e-mail or password/);
    vi.stubGlobal("fetch", mockFirebase(400, { error: { message: "WEAK_PASSWORD" } }));
    await expect(loginWithCredentials("driver@example.com", "123")).rejects.toThrow(/too weak/);
    vi.stubGlobal("fetch", mockFirebase(429, { error: { message: "TOO_MANY_ATTEMPTS_TRY_LATER" } }));
    await expect(loginWithCredentials("driver@example.com", "secret123")).rejects.toThrow(/Too many attempts/);
  });

  it("suggests browser login when no password account exists", async () => {
    const fetchMock = mockFirebase(400, { error: { message: "EMAIL_NOT_FOUND" } });
    vi.stubGlobal("fetch", fetchMock);
    await expect(loginWithCredentials("driver@example.com", "secret123")).rejects.toMatchObject({
      code: "EMAIL_NOT_FOUND",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("creates an account on signUp when requested and the e-mail is unknown", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "EMAIL_NOT_FOUND" } }), { status: 400 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ localId: TEST_UID, email: "new@example.com" }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const profile = await loginWithCredentials("new@example.com", "secret123", { createAccount: true });
    expect(profile.uid).toBe(TEST_UID);
    expect(String(fetchMock.mock.calls[1][0])).toContain(":signUp?key=");
  });

  it("does not create an account when createAccount is false", async () => {
    const fetchMock = mockFirebase(400, { error: { message: "EMAIL_NOT_FOUND" } });
    vi.stubGlobal("fetch", fetchMock);
    await expect(loginWithCredentials("new@example.com", "secret123")).rejects.toBeInstanceOf(MyCarError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("validates e-mail and password locally", async () => {
    await expect(loginWithCredentials("not-an-email", "secret123")).rejects.toBeInstanceOf(ValidationError);
    await expect(loginWithCredentials("driver@example.com", "")).rejects.toBeInstanceOf(ValidationError);
  });
});
