import { DATE_FORMAT, LOCALE, formatFineractDate } from "./dates.js";
import { FineractError, type FineractFieldError } from "./errors.js";
import { assertWebhookUrl, explainUnreachable, hookMatches, webhookBody } from "./hooks.js";
import type {
  Client,
  CommandResult,
  EnsureWebhookInput,
  EnsureWebhookResult,
  FineractConfig,
  GlAccount,
  Hook,
  JournalEntry,
  JournalEntryFilter,
  Loan,
  Page,
  RepaymentInput,
} from "./types.js";

type Query = Record<string, string | number | undefined>;

export interface RequestOptions {
  query?: Query;
  body?: unknown;
}

export function createFineractClient(cfg: FineractConfig) {
  const doFetch = cfg.fetch ?? fetch;
  const root = `${cfg.baseUrl.replace(/\/+$/, "")}/fineract-provider/api/v1`;
  const auth = "Basic " + Buffer.from(`${cfg.user}:${cfg.password}`).toString("base64");

  async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const url = new URL(root + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }

    const res = await doFetch(url, {
      method,
      headers: {
        Authorization: auth,
        "Fineract-Platform-TenantId": cfg.tenant,
        Accept: "application/json",
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

    const text = await res.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }

    if (!res.ok) {
      const b = (json ?? {}) as { defaultUserMessage?: string; developerMessage?: string; errors?: FineractFieldError[] };
      const msg = b.defaultUserMessage ?? b.developerMessage ?? (text.slice(0, 200) || res.statusText);
      throw new FineractError(res.status, `Fineract ${method} ${path} failed (${res.status}): ${msg}`, b.errors ?? [], json ?? text);
    }
    return json as T;
  }

  const self = {
    /** escape hatch for endpoints this client does not wrap yet */
    request,

    getLoan: (id: number, opts: { associations?: string[] } = {}) =>
      request<Loan>("GET", `/loans/${id}`, {
        query: { associations: opts.associations?.length ? opts.associations.join(",") : undefined },
      }),

    /** First row of a datatable entry for one client or loan, or undefined when there is none. */
    getDatatableRow: async <T = Record<string, unknown>>(table: string, entityId: number): Promise<T | undefined> => {
      const rows = await request<T[] | undefined>("GET", `/datatables/${encodeURIComponent(table)}/${entityId}`);
      return Array.isArray(rows) ? rows[0] : undefined;
    },

    listHooks: () => request<Hook[]>("GET", "/hooks"),

    deleteHook: (id: number) => request<CommandResult>("DELETE", `/hooks/${id}`),

    /** Creates the webhook, or fixes it if one with this display name already exists. Safe to run repeatedly. */
    ensureWebhook: async (input: EnsureWebhookInput): Promise<EnsureWebhookResult> => {
      assertWebhookUrl(input.url);
      const existing = (await request<Hook[]>("GET", "/hooks")).find((h) => h.displayName === input.displayName);
      if (!existing) {
        const created = await request<{ resourceId: number }>("POST", "/hooks", { body: webhookBody(input) }).catch(explainUnreachable(input.url));
        return { id: created.resourceId, created: true, updated: false };
      }
      if (hookMatches(existing, input)) return { id: existing.id, created: false, updated: false };
      await request("PUT", `/hooks/${existing.id}`, { body: webhookBody(input) }).catch(explainUnreachable(input.url));
      return { id: existing.id, created: false, updated: true };
    },

    getClient: (id: number) => request<Client>("GET", `/clients/${id}`),

    repayLoan: (loanId: number, r: RepaymentInput) =>
      request<CommandResult>("POST", `/loans/${loanId}/transactions`, {
        query: { command: "repayment" },
        body: {
          transactionDate: formatFineractDate(r.date),
          transactionAmount: r.amount,
          dateFormat: DATE_FORMAT,
          locale: LOCALE,
          ...(r.externalId ? { externalId: r.externalId } : {}),
          ...(r.note ? { note: r.note } : {}),
        },
      }),

    addLoanNote: (loanId: number, note: string) =>
      request<CommandResult>("POST", `/loans/${loanId}/notes`, { body: { note } }),

    /** The GL account with this code, for settings that name an account by code rather than id. */
    findGlAccountByCode: async (code: string): Promise<GlAccount | undefined> =>
      (await request<GlAccount[]>("GET", "/glaccounts")).find((a) => a.glCode === code),

    /** Every journal entry matching the filter, reading page after page. */
    listAllJournalEntries: async (f: Omit<JournalEntryFilter, "offset" | "limit"> = {}, pageSize = 200) => {
      const all: JournalEntry[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const page = await self.listJournalEntries({ ...f, offset, limit: pageSize });
        all.push(...page.pageItems);
        if (page.pageItems.length < pageSize || all.length >= page.totalFilteredRecords) return all;
      }
    },

    listJournalEntries: (f: JournalEntryFilter = {}) =>
      request<Page<JournalEntry>>("GET", "/journalentries", {
        query: {
          loanId: f.loanId,
          glAccountId: f.glAccountId,
          transactionId: f.transactionId,
          fromDate: f.fromDate ? formatFineractDate(f.fromDate) : undefined,
          toDate: f.toDate ? formatFineractDate(f.toDate) : undefined,
          dateFormat: f.fromDate || f.toDate ? DATE_FORMAT : undefined,
          locale: f.fromDate || f.toDate ? LOCALE : undefined,
          offset: f.offset,
          limit: f.limit,
        },
      }),
  };
  return self;
}

export type FineractClient = ReturnType<typeof createFineractClient>;
