import { describe, expect, it, vi } from "vitest";
import { createVerifyHandler, DEFAULT_ALLOWED_COUNTRY_CODES, RELAY_LIMITS } from "./verify-relay.js";

const ENV = { VONAGE_API_KEY: "key", VONAGE_API_SECRET: "secret", VONAGE_BRAND_NAME: "Sift" };
const REQUEST_ID = "c9f1d1a6-1111-2222-3333-444455556666";

function vonage(status: number, body?: unknown): typeof fetch {
  return vi.fn(async () =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  ) as unknown as typeof fetch;
}

function post(body: unknown, ip = "203.0.113.7", contentType = "application/json"): Request {
  return new Request("https://sift.example/api/verify", {
    method: "POST",
    headers: { "Content-Type": contentType, "x-real-ip": ip },
    body: JSON.stringify(body),
  });
}

async function answer(response: Response): Promise<[number, unknown]> {
  return [response.status, await response.json()];
}

describe("hosted SMS relay (/api/verify)", () => {
  it("texts a code with the server's Vonage keys and returns only the request id", async () => {
    const fetchImpl = vonage(202, { request_id: REQUEST_ID });
    const handle = createVerifyHandler({ env: ENV, fetchImpl });
    expect(await answer(await handle(post({ action: "start", phone: "+49 170 1234567" })))).toEqual([
      200,
      { requestId: REQUEST_ID },
    ]);
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.nexmo.com/v2/verify");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("key:secret").toString("base64")}`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      brand: "Sift",
      workflow: [{ channel: "sms", to: "491701234567" }],
    });
  });

  it("reports check outcomes without handing out a token", async () => {
    const check = async (status: number, body?: unknown) =>
      answer(
        await createVerifyHandler({ env: ENV, fetchImpl: vonage(status, body) })(
          post({ action: "check", requestId: REQUEST_ID, code: "1234" }),
        ),
      );
    expect(await check(200, { status: "completed" })).toEqual([200, { outcome: "ok" }]);
    expect(await check(400)).toEqual([200, { outcome: "wrong" }]);
    expect(await check(410)).toEqual([200, { outcome: "expired" }]);
    expect(await check(429)).toEqual([429, { error: "rate-limited" }]);
    expect(await check(401)).toEqual([502, { error: "rejected" }]);
  });

  it("maps Vonage start errors to statuses the desktop app understands", async () => {
    const start = async (fetchImpl: typeof fetch) =>
      answer(await createVerifyHandler({ env: ENV, fetchImpl })(post({ action: "start", phone: "+491701234567" })));
    expect(await start(vonage(409))).toEqual([409, { error: "busy" }]);
    expect(await start(vonage(422))).toEqual([502, { error: "rejected" }]);
    expect(
      await start((async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch),
    ).toEqual([504, { error: "offline" }]);
  });

  it("says when the deployment has no Vonage keys", async () => {
    const fetchImpl = vonage(202, { request_id: REQUEST_ID });
    const handle = createVerifyHandler({ env: { VONAGE_API_KEY: "REPLACE_WITH_KEY" }, fetchImpl });
    expect(await answer(await handle(post({ action: "start", phone: "+491701234567" })))).toEqual([
      503,
      { error: "not-configured" },
    ]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses bad input before calling Vonage", async () => {
    const fetchImpl = vonage(202, { request_id: REQUEST_ID });
    const handle = createVerifyHandler({ env: ENV, fetchImpl });
    for (const body of [
      { action: "start", phone: "0170 123" },
      { action: "check", requestId: "../../v2/verify", code: "1234" },
      { action: "check", requestId: REQUEST_ID, code: "12ab" },
      { action: "delete-everything" },
      ["start"],
    ]) {
      expect((await handle(post(body))).status).toBe(400);
    }
    expect((await handle(post({ action: "start" }, "1.1.1.1", "text/plain"))).status).toBe(400);
    expect((await handle(new Request("https://sift.example/api/verify"))).status).toBe(405);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("limits texts per caller and per number", async () => {
    let now = 1_000_000;
    const handle = createVerifyHandler({
      env: ENV,
      fetchImpl: vonage(202, { request_id: REQUEST_ID }),
      now: () => now,
    });
    const start = (ip: string, phone = "+491701234567") => handle(post({ action: "start", phone }, ip));

    for (let i = 0; i < RELAY_LIMITS.startsPerPhone; i++) expect((await start(`198.51.100.${i}`)).status).toBe(200);
    expect((await start("198.51.100.99")).status).toBe(429);

    for (let i = 0; i < RELAY_LIMITS.startsPerIp; i++) {
      expect((await start("192.0.2.1", `+4917000000${i}0`)).status).toBe(200);
    }
    expect((await start("192.0.2.1", "+491709999999")).status).toBe(429);

    now += RELAY_LIMITS.windowMs;
    expect((await start("192.0.2.1", "+491709999999")).status).toBe(200);
  });

  it("only texts allowed countries when VERIFY_ALLOWED_COUNTRY_CODES is set", async () => {
    const handle = createVerifyHandler({
      env: { ...ENV, VERIFY_ALLOWED_COUNTRY_CODES: "+49, 43" },
      fetchImpl: vonage(202, { request_id: REQUEST_ID }),
    });
    expect((await handle(post({ action: "start", phone: "+491701234567" }))).status).toBe(200);
    expect((await handle(post({ action: "start", phone: "+4366412345678" }, "192.0.2.9"))).status).toBe(200);
    expect(await answer(await handle(post({ action: "start", phone: "+88216123456" }, "192.0.2.10")))).toEqual([
      403,
      { error: "country-not-allowed" },
    ]);
  });

  it("only texts European numbers when no country list is set", async () => {
    const fetchImpl = vonage(202, { request_id: REQUEST_ID });
    const handle = createVerifyHandler({ env: ENV, fetchImpl });
    expect(DEFAULT_ALLOWED_COUNTRY_CODES).toContain("49");
    expect((await handle(post({ action: "start", phone: "+447700900123" }, "192.0.2.20"))).status).toBe(200);
    for (const phone of ["+88216123456", "+2348031234567", "+18765551234"]) {
      expect((await handle(post({ action: "start", phone }, "192.0.2.21"))).status).toBe(403);
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("refuses to text anyone when the country list is malformed", async () => {
    const fetchImpl = vonage(202, { request_id: REQUEST_ID });
    for (const list of ["49,DE", "49;43", "+0", "49,,43"]) {
      const handle = createVerifyHandler({ env: { ...ENV, VERIFY_ALLOWED_COUNTRY_CODES: list }, fetchImpl });
      expect(await answer(await handle(post({ action: "start", phone: "+491701234567" })))).toEqual([
        503,
        { error: "not-configured" },
      ]);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("caps the texts one instance sends however many callers and numbers are used", async () => {
    const handle = createVerifyHandler({ env: ENV, fetchImpl: vonage(202, { request_id: REQUEST_ID }) });
    const start = (i: number) =>
      handle(post({ action: "start", phone: `+4917${String(i).padStart(8, "0")}` }, `198.18.${i >> 8}.${i & 255}`));
    for (let i = 0; i < RELAY_LIMITS.startsPerInstance; i++) expect((await start(i)).status).toBe(200);
    expect((await start(RELAY_LIMITS.startsPerInstance)).status).toBe(429);
  });

  it("rate-limits cancels like checks", async () => {
    const handle = createVerifyHandler({ env: ENV, fetchImpl: vonage(204) });
    const cancel = () => handle(post({ action: "cancel", requestId: REQUEST_ID }, "192.0.2.30"));
    for (let i = 0; i < RELAY_LIMITS.checksPerIp; i++) expect((await cancel()).status).toBe(200);
    expect((await cancel()).status).toBe(429);
  });
});
