# @kopesha/fineract

A typed client for the Apache Fineract 1.x REST API, plus helpers for reading its webhooks.
It is the Fineract half of [Kopesha](https://github.com/kopesha/demo), a connector that pays out
loans in USDC on Stellar and posts the repayments back. It has no runtime dependencies and uses
the `fetch` built into Node 22.

It is not on npm yet. Install it from GitHub, which builds it on install:

```sh
npm install git+https://github.com/kopesha/fineract.git#v0.1.0
```

## Use

```ts
import { createFineractClient } from "@kopesha/fineract";

const fineract = createFineractClient({
  baseUrl: "http://localhost:8080", // no /fineract-provider, the client adds it
  tenant: "default",
  user: "mifos",
  password: "password",
});

const loan = await fineract.getLoan(7, { associations: ["transactions"] });

// the external id is what makes retries safe: Fineract refuses a repeat
await fineract.repayLoan(7, {
  date: new Date(),
  amount: 5,
  externalId: "stellar-25823078550351873",
  note: "Stellar transaction 254e2353...",
});
```

Every call that Fineract rejects throws a `FineractError` carrying the HTTP status and Fineract's
field errors:

```ts
import { FineractError } from "@kopesha/fineract";

try {
  await fineract.repayLoan(7, { date: new Date(), amount: -1 });
} catch (e) {
  if (e instanceof FineractError) console.error(e.status, e.errors);
}
```

Anything the client does not wrap yet is available through `fineract.request(method, path, { query, body })`.

| Method | What it does |
|---|---|
| `getLoan(id, { associations })` | One loan, optionally with its `transactions` |
| `getClient(id)` | One client |
| `getDatatableRow(table, id)` | First row of a datatable entry, or `undefined` |
| `repayLoan(id, { date, amount, externalId, note })` | Posts a repayment |
| `addLoanNote(id, note)` | Adds a note to a loan |
| `listJournalEntries(filter)` / `listAllJournalEntries(filter)` | Journal entries by loan, GL account or date, one page or all |
| `findGlAccountByCode(code)` | Looks up a GL account by its code |
| `ensureWebhook({ displayName, url })` / `listHooks()` / `deleteHook(id)` | Webhook registration |

## Webhooks

Fineract's `Web` hook has some rules that are not obvious, all found by running it:

- The payload URL must end in `/` and cannot have a query string. Fineract uses it as a base URL.
  There is no secret or signature field, so put a secret in the path: `/webhooks/fineract/<secret>/`.
- Fineract sends a test request to the URL **while saving the hook**. The receiver has to be running,
  and the address has to work from inside the Fineract container (`host.docker.internal` for a receiver
  on your machine). Otherwise Fineract answers `url.invalid`, which `ensureWebhook` turns into a message
  that says what is wrong.
- The disbursed amount is not in a `DISBURSE` payload, only the loan id and the transaction id. Read the
  amount from the loan's transactions.
- Some payloads, `REPAYMENT` among them, have no `response` at all. The helpers return `undefined` for
  what is missing and never throw.

```ts
import { disbursementIdFromHook, loanIdFromHook, type HookPayload } from "@kopesha/fineract";

function handle(payload: HookPayload) {
  const loanId = loanIdFromHook(payload); // number | undefined
  const transactionId = disbursementIdFromHook(payload); // for DISBURSE events
  return { loanId, transactionId };
}

await fineract.ensureWebhook({
  displayName: "kopesha",
  url: "http://host.docker.internal:3000/webhooks/fineract/a-long-random-secret/",
});
```

## Journal entries

Fineract books each loan transaction as several entries. `transactionId` is `"L"` plus the loan
transaction id, and `loanTransactionIdOf` reads it. An undone transaction leaves its entries and
mirror entries under one id, so group by transaction and net the amounts before treating them as cash.

```ts
import { loanTransactionIdOf } from "@kopesha/fineract";

const treasury = await fineract.findGlAccountByCode("11000");
const entries = await fineract.listAllJournalEntries({ glAccountId: treasury!.id });
const ids = entries.map(loanTransactionIdOf); // e.g. [1, 3, 4, 4]
```

## Tests

```sh
npm test                                              # unit tests, no network
FINERACT_BASE_URL=http://localhost:18080 npm test     # also runs the live tests against a real Fineract
```

The live tests start their own listener for the webhook cases. If Fineract runs in Docker on Linux, give
it `--add-host host.docker.internal:host-gateway`. Set `LIVE_WEBHOOK_HOST` to use another host name.

## License

Apache-2.0, see [LICENSE](LICENSE).
