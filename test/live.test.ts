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
