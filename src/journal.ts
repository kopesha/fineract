import type { JournalEntry } from "./types.js";

/** The loan transaction an entry belongs to: "L12" is 12, anything else (savings, manual) is undefined. */
export function loanTransactionIdOf(entry: Pick<JournalEntry, "transactionId">): number | undefined {
  const m = /^L(\d+)$/.exec(entry.transactionId);
  return m ? Number(m[1]) : undefined;
}
