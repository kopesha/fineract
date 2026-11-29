import { describe, expect, it, vi } from "vitest";
import { FineractError, createFineractClient, formatFineractDate } from "../src/index.js";

function mockFetch(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

function client(fetchImpl: typeof fetch) {
  return createFineractClient({
    baseUrl: "http://fineract:8080/",
    tenant: "default",
    user: "mifos",
    password: "password",
    fetch: fetchImpl,
  });
}

describe("requests", () => {
  it("sends basic auth and the tenant header to the api root", async () => {
    const f = mockFetch(200, { id: 7 });
    await client(f as unknown as typeof fetch).getLoan(7);
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe("http://fineract:8080/fineract-provider/api/v1/loans/7");
    const h = init.headers as Record<string, string>;
    expect(h.Authorization).toBe("Basic " + Buffer.from("mifos:password").toString("base64"));
    expect(h["Fineract-Platform-TenantId"]).toBe("default");
  });

  it("posts a repayment with explicit date format and external id", async () => {
    const f = mockFetch(200, { resourceId: 3, loanId: 7 });
    await client(f as unknown as typeof fetch).repayLoan(7, {
      date: "2026-11-29T10:00:00Z",
      amount: 25.5,
      externalId: "abc123",
    });
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe("/fineract-provider/api/v1/loans/7/transactions");
    expect(url.searchParams.get("command")).toBe("repayment");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      transactionDate: "29 November 2026",
      transactionAmount: 25.5,
      dateFormat: "dd MMMM yyyy",
      locale: "en",
      externalId: "abc123",
    });
  });

  it("filters journal entries by loan and skips unset params", async () => {
    const f = mockFetch(200, { totalFilteredRecords: 0, pageItems: [] });
    await client(f as unknown as typeof fetch).listJournalEntries({ loanId: 7, limit: 50 });
    const [url] = f.mock.calls[0] as unknown as [URL];
    expect(url.searchParams.get("loanId")).toBe("7");
    expect(url.searchParams.get("limit")).toBe("50");
    expect(url.searchParams.has("fromDate")).toBe(false);
    expect(url.searchParams.has("dateFormat")).toBe(false);
  });

  it("sends a date format only when dates are filtered", async () => {
    const f = mockFetch(200, { totalFilteredRecords: 0, pageItems: [] });
    await client(f as unknown as typeof fetch).listJournalEntries({ fromDate: "2026-01-05" });
    const [url] = f.mock.calls[0] as unknown as [URL];
    expect(url.searchParams.get("fromDate")).toBe("05 January 2026");
    expect(url.searchParams.get("dateFormat")).toBe("dd MMMM yyyy");
  });
});

describe("errors", () => {
  it("raises FineractError with the field errors", async () => {
    const f = mockFetch(400, {
      defaultUserMessage: "Validation errors exist.",
      errors: [{ parameterName: "transactionAmount", defaultUserMessage: "must be positive" }],
    });
    const err = await client(f as unknown as typeof fetch)
      .repayLoan(1, { date: new Date(), amount: -1 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(FineractError);
    expect(err.status).toBe(400);
    expect(err.errors[0].parameterName).toBe("transactionAmount");
  });

  it("survives a non json error body", async () => {
    const f = vi.fn(async () => new Response("<html>bad gateway</html>", { status: 502 }));
    const err = await client(f as unknown as typeof fetch).getClient(1).catch((e) => e);
    expect(err).toBeInstanceOf(FineractError);
    expect(err.status).toBe(502);
  });
});

describe("formatFineractDate", () => {
  it("uses utc so the day does not drift", () => {
    expect(formatFineractDate(new Date("2026-03-01T23:30:00Z"))).toBe("01 March 2026");
  });

  it("rejects garbage", () => {
    expect(() => formatFineractDate("nope")).toThrow(RangeError);
  });
});
