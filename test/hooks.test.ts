import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_WEBHOOK_EVENTS,
  assertWebhookUrl,
  createFineractClient,
  disbursementIdFromHook,
  loanIdFromHook,
  type HookPayload,
} from "../src/index.js";

// replies in order, one per call, and remembers what was asked
function scripted(replies: unknown[]) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const f = vi.fn(async (url: URL, init: RequestInit) => {
    calls.push({ method: init.method as string, path: url.pathname.replace("/fineract-provider/api/v1", "") + url.search, body: init.body ? JSON.parse(init.body as string) : undefined });
    const next = replies.shift();
    return new Response(next === undefined ? "" : JSON.stringify(next), { status: 200 });
  });
  const client = createFineractClient({
    baseUrl: "http://f:8080",
    tenant: "default",
    user: "u",
    password: "p",
    fetch: f as unknown as typeof fetch,
  });
  return { client, calls };
}

const URL_OK = "http://connector:3000/webhooks/fineract/abc123/";

const storedHook = (over: Record<string, unknown> = {}) => ({
  id: 5,
  name: "Web",
  displayName: "kopesha",
  isActive: true,
  events: [...DEFAULT_WEBHOOK_EVENTS].reverse(),
  config: [
    { fieldName: "Content Type", fieldValue: "json" },
    { fieldName: "Payload URL", fieldValue: URL_OK },
  ],
  ...over,
});

describe("assertWebhookUrl", () => {
  it("accepts a url ending in a slash", () => {
    expect(() => assertWebhookUrl(URL_OK)).not.toThrow();
  });
  it.each([
    ["no trailing slash", "http://c:3000/webhooks/fineract/abc"],
    ["a query string", "http://c:3000/webhooks/fineract/abc/?token=1"],
    ["a fragment", "http://c:3000/x/#y"],
    ["not a url", "connector:3000"],
  ])("rejects %s", (_n, url) => {
    expect(() => assertWebhookUrl(url)).toThrow();
  });
});

describe("ensureWebhook", () => {
  it("creates the hook with the template picked by name and a config map", async () => {
    const { client, calls } = scripted([[], { resourceId: 9 }]);
    const res = await client.ensureWebhook({ displayName: "kopesha", url: URL_OK });
    expect(res).toEqual({ id: 9, created: true, updated: false });
    expect(calls[1]).toMatchObject({ method: "POST", path: "/hooks" });
    expect(calls[1]?.body).toMatchObject({
      name: "Web",
      displayName: "kopesha",
      isActive: true,
      config: { "Payload URL": URL_OK, "Content Type": "json" },
    });
    expect(calls[1]?.body).not.toHaveProperty("templateId");
  });

  it("does nothing when the hook already matches, whatever the event order", async () => {
    const { client, calls } = scripted([[storedHook()]]);
    const res = await client.ensureWebhook({ displayName: "kopesha", url: URL_OK });
    expect(res).toEqual({ id: 5, created: false, updated: false });
    expect(calls).toHaveLength(1);
  });

  it("updates the hook when the url changed", async () => {
    const { client, calls } = scripted([[storedHook()], {}]);
    const res = await client.ensureWebhook({ displayName: "kopesha", url: "http://other:1/webhooks/fineract/zzz/" });
    expect(res).toEqual({ id: 5, created: false, updated: true });
    expect(calls[1]).toMatchObject({ method: "PUT", path: "/hooks/5" });
  });

  it("updates a hook that was switched off", async () => {
    const { client, calls } = scripted([[storedHook({ isActive: false })], {}]);
    expect((await client.ensureWebhook({ displayName: "kopesha", url: URL_OK })).updated).toBe(true);
    expect(calls[1]?.method).toBe("PUT");
  });

  it("leaves other people's hooks alone", async () => {
    const { client, calls } = scripted([[storedHook({ displayName: "someone else" })], { resourceId: 10 }]);
    expect((await client.ensureWebhook({ displayName: "kopesha", url: URL_OK })).created).toBe(true);
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST"]);
  });

  it("refuses a bad url before calling fineract", async () => {
    const { client, calls } = scripted([]);
    await expect(client.ensureWebhook({ displayName: "k", url: "http://c/x" })).rejects.toThrow(/slash/);
    expect(calls).toHaveLength(0);
  });
});

describe("loan reads", () => {
  it("asks for associations only when given", async () => {
    const { client, calls } = scripted([{ id: 1 }, { id: 1 }]);
    await client.getLoan(1);
    await client.getLoan(1, { associations: ["transactions", "repaymentSchedule"] });
    expect(calls[0]?.path).toBe("/loans/1");
    expect(calls[1]?.path).toBe("/loans/1?associations=transactions%2CrepaymentSchedule");
  });

  it("returns the first datatable row", async () => {
    const { client } = scripted([[{ client_id: 1, stellar_address: "GA" }]]);
    expect(await client.getDatatableRow<{ stellar_address: string }>("stellar_client", 1)).toMatchObject({
      stellar_address: "GA",
    });
  });

  it("returns undefined for a missing datatable row, which fineract answers with an empty 200", async () => {
    const { client } = scripted([undefined]);
    expect(await client.getDatatableRow("stellar_client", 99)).toBeUndefined();
  });

  it("returns undefined for an empty list", async () => {
    const { client } = scripted([[]]);
    expect(await client.getDatatableRow("stellar_client", 99)).toBeUndefined();
  });
});

describe("hook payload helpers", () => {
  // shapes taken from real webhooks
  const approve: HookPayload = { entityName: "LOAN", clientId: 1, response: { loanId: 3, resourceId: 3 } };
  const disburse: HookPayload = { entityName: "LOAN", response: { loanId: 3, resourceId: 3, subResourceId: 7 } };
  const noResponse: HookPayload = { entityName: "LOAN", actionName: "REPAYMENT", request: { transactionAmount: 15 } };

  it("reads the loan id", () => {
    expect(loanIdFromHook(approve)).toBe(3);
    expect(loanIdFromHook(disburse)).toBe(3);
  });

  it("reads the disbursement transaction id", () => {
    expect(disbursementIdFromHook(disburse)).toBe(7);
    expect(disbursementIdFromHook(approve)).toBeUndefined();
  });

  it("copes with a payload that has no response", () => {
    expect(loanIdFromHook(noResponse)).toBeUndefined();
    expect(loanIdFromHook(undefined)).toBeUndefined();
    expect(loanIdFromHook({ response: { loanId: "3" as unknown as number } })).toBeUndefined();
  });
});
