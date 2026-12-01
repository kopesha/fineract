import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { FineractError, createFineractClient, loanTransactionIdOf, type JournalEntry } from "../src/index.js";

// real entries on the treasury GL account: a disbursement, a repayment, and a repayment that was undone
const fixture = JSON.parse(readFileSync(new URL("./fixtures/journal-treasury.json", import.meta.url), "utf8")) as {
  totalFilteredRecords: number;
  pageItems: JournalEntry[];
};

function clientWith(replies: (url: URL) => unknown) {
  const urls: URL[] = [];
  const f = vi.fn(async (url: URL) => {
    urls.push(url);
    return new Response(JSON.stringify(replies(url)), { status: 200 });
  });
  const client = createFineractClient({ baseUrl: "http://f:8080", tenant: "default", user: "u", password: "p", fetch: f as unknown as typeof fetch });
  return { client, urls };
}

describe("loanTransactionIdOf", () => {
  it.each([
    ["L1", 1],
    ["L12", 12],
    ["L400", 400],
  ])("%s is loan transaction %i", (id, n) => {
    expect(loanTransactionIdOf({ transactionId: id })).toBe(n);
  });

  it.each(["S4", "L", "12", "L1a", "l3", "", "LL3"])("%j is not a loan transaction", (id) => {
    expect(loanTransactionIdOf({ transactionId: id })).toBeUndefined();
  });

  it("reads every id in the real fixture", () => {
    expect(fixture.pageItems.map(loanTransactionIdOf)).toEqual([1, 3, 4, 4]);
  });
});

describe("the real treasury entries", () => {
  it("carry what a reader needs", () => {
    const [disbursement, repayment] = fixture.pageItems as [JournalEntry, JournalEntry];
    expect(disbursement).toMatchObject({ entryType: { value: "CREDIT" }, amount: 25, glAccountCode: "11000", entityId: 2 });
    expect(repayment).toMatchObject({ entryType: { value: "DEBIT" }, amount: 10, entityType: { value: "LOAN" } });
  });

  it("show an undone repayment as an entry and its mirror under one transaction id", () => {
    const l4 = fixture.pageItems.filter((e) => e.transactionId === "L4");
    expect(l4.map((e) => e.entryType.value).sort()).toEqual(["CREDIT", "DEBIT"]);
    expect(l4.every((e) => e.amount === 5)).toBe(true);
  });
});

describe("listAllJournalEntries", () => {
  const entry = (n: number) => ({ id: n, transactionId: `L${n}`, amount: n });

  it("reads page after page and stops at the total", async () => {
    const all = [1, 2, 3, 4, 5].map(entry);
    const { client, urls } = clientWith((u) => {
      const offset = Number(u.searchParams.get("offset"));
      return { totalFilteredRecords: 5, pageItems: all.slice(offset, offset + 2) };
    });
    const got = await client.listAllJournalEntries({ glAccountId: 1 }, 2);
    expect(got.map((e) => (e as unknown as { id: number }).id)).toEqual([1, 2, 3, 4, 5]);
    expect(urls.map((u) => u.searchParams.get("offset"))).toEqual(["0", "2", "4"]);
    expect(urls.every((u) => u.searchParams.get("glAccountId") === "1" && u.searchParams.get("limit") === "2")).toBe(true);
  });

  it("does not ask for an extra page when the total is an exact multiple", async () => {
    const all = [1, 2, 3, 4].map(entry);
    const { client, urls } = clientWith((u) => {
      const offset = Number(u.searchParams.get("offset"));
      return { totalFilteredRecords: 4, pageItems: all.slice(offset, offset + 2) };
    });
    expect(await client.listAllJournalEntries({}, 2)).toHaveLength(4);
    expect(urls).toHaveLength(2);
  });

  it("returns nothing for no entries after a single request", async () => {
    const { client, urls } = clientWith(() => ({ totalFilteredRecords: 0, pageItems: [] }));
    expect(await client.listAllJournalEntries()).toEqual([]);
    expect(urls).toHaveLength(1);
  });
});

describe("findGlAccountByCode", () => {
  const accounts = [
    { id: 1, name: "Stellar treasury (USDC)", glCode: "11000" },
    { id: 2, name: "Loan portfolio", glCode: "11100" },
  ];

  it("finds the account by its code", async () => {
    const { client } = clientWith(() => accounts);
    expect(await client.findGlAccountByCode("11000")).toMatchObject({ id: 1, name: "Stellar treasury (USDC)" });
  });

  it("is undefined for an unknown code", async () => {
    const { client } = clientWith(() => accounts);
    expect(await client.findGlAccountByCode("99999")).toBeUndefined();
  });
});

describe("a webhook url fineract cannot reach", () => {
  function rejecting(errors: object[]) {
    const f = vi.fn(async (_url: URL, init: RequestInit) =>
      init.method === "GET" ? new Response("[]", { status: 200 }) : new Response(JSON.stringify({ defaultUserMessage: "Validation errors exist.", errors }), { status: 400 }),
    );
    return createFineractClient({ baseUrl: "http://f:8080", tenant: "default", user: "u", password: "p", fetch: f as unknown as typeof fetch });
  }
  const URL_OK = "http://connector:3000/webhooks/fineract/abc/";

  it("is explained instead of reported as url.invalid", async () => {
    const c = rejecting([{ developerMessage: "Failed data validation due to: url.invalid." }]);
    const err = await c.ensureWebhook({ displayName: "k", url: URL_OK }).catch((e) => e);
    expect(err.message).toContain("could not reach");
    expect(err.message).toContain("already be running");
    expect(err.cause).toBeInstanceOf(FineractError);
  });

  it("leaves other rejections alone", async () => {
    const c = rejecting([{ developerMessage: "something else" }]);
    const err = await c.ensureWebhook({ displayName: "k", url: URL_OK }).catch((e) => e);
    expect(err).toBeInstanceOf(FineractError);
  });
});
