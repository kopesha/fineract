import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { FineractError, createFineractClient } from "../src/index.js";

// runs only against a real Fineract: FINERACT_BASE_URL=http://localhost:8080 npm test
const base = process.env.FINERACT_BASE_URL;

describe.skipIf(!base)("live fineract", () => {
  const make = (password: string) =>
    createFineractClient({
      baseUrl: base!,
      tenant: process.env.FINERACT_TENANT ?? "default",
      user: process.env.FINERACT_USER ?? "mifos",
      password,
    });
  const good = process.env.FINERACT_PASSWORD ?? "password";

  it("rejects bad credentials with a 401", async () => {
    const err = await make("wrong").getClient(1).catch((e) => e);
    expect(err).toBeInstanceOf(FineractError);
    expect(err.status).toBe(401);
  });

  it("maps a missing loan to a 404", async () => {
    const err = await make(good).getLoan(999999).catch((e) => e);
    expect(err).toBeInstanceOf(FineractError);
    expect(err.status).toBe(404);
  });

  it("lists journal entries", async () => {
    const page = await make(good).listJournalEntries({ limit: 5 });
    expect(Array.isArray(page.pageItems)).toBe(true);
  });
});

// Fineract calls the url while saving a hook, so something has to be listening there.
// It reaches this machine as host.docker.internal when it runs in Docker, override with LIVE_WEBHOOK_HOST.
describe.skipIf(!base)("live webhooks", () => {
  const name = `kopesha-live-${Date.now()}`;

  it("creates, leaves alone, updates and removes a webhook", async () => {
    const server = createServer((_req, res) => res.end("ok"));
    await new Promise<void>((r) => server.listen(0, "0.0.0.0", r));
    const port = (server.address() as AddressInfo).port;
    const url = `http://${process.env.LIVE_WEBHOOK_HOST ?? "host.docker.internal"}:${port}/webhooks/fineract/live-test-secret/`;

    const c = createFineractClient({
      baseUrl: base!,
      tenant: process.env.FINERACT_TENANT ?? "default",
      user: process.env.FINERACT_USER ?? "mifos",
      password: process.env.FINERACT_PASSWORD ?? "password",
    });
    try {
      const first = await c.ensureWebhook({ displayName: name, url });
      expect(first.created).toBe(true);
      try {
        expect(await c.ensureWebhook({ displayName: name, url })).toEqual({ id: first.id, created: false, updated: false });

        const moved = await c.ensureWebhook({ displayName: name, url: url.replace("live-test-secret", "other-secret") });
        expect(moved).toEqual({ id: first.id, created: false, updated: true });

        const stored = (await c.listHooks()).find((h) => h.id === first.id);
        expect(stored?.config.find((x) => x.fieldName === "Payload URL")?.fieldValue).toContain("other-secret");
        expect(stored?.events).toHaveLength(4);
      } finally {
        await c.deleteHook(first.id);
      }
      expect((await c.listHooks()).some((h) => h.id === first.id)).toBe(false);
    } finally {
      server.close();
    }
  }, 30_000);

  it("explains a webhook url nothing is listening on", async () => {
    const c = createFineractClient({
      baseUrl: base!,
      tenant: process.env.FINERACT_TENANT ?? "default",
      user: process.env.FINERACT_USER ?? "mifos",
      password: process.env.FINERACT_PASSWORD ?? "password",
    });
    const err = await c
      .ensureWebhook({ displayName: `${name}-dead`, url: `http://${process.env.LIVE_WEBHOOK_HOST ?? "host.docker.internal"}:9/hook/` })
      .catch((e) => e);
    expect(err.message).toContain("could not reach");
  }, 30_000);
});

describe.skipIf(!base)("live journal", () => {
  const make = () =>
    createFineractClient({
      baseUrl: base!,
      tenant: process.env.FINERACT_TENANT ?? "default",
      user: process.env.FINERACT_USER ?? "mifos",
      password: process.env.FINERACT_PASSWORD ?? "password",
    });

  it("finds no account for an unused code and lists entries for a real one", async () => {
    const c = make();
    expect(await c.findGlAccountByCode("99999")).toBeUndefined();
    const all = await c.listAllJournalEntries({}, 3);
    const page = await c.listJournalEntries({ limit: 1000 });
    expect(all).toHaveLength(page.totalFilteredRecords);
  }, 30_000);
});
