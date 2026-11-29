export interface FineractConfig {
  /** e.g. http://localhost:8080, without the /fineract-provider path */
  baseUrl: string;
  tenant: string;
  user: string;
  password: string;
  /** override for tests */
  fetch?: typeof fetch;
}

export interface Currency {
  code: string;
  name?: string;
  decimalPlaces?: number;
}

export interface LoanStatus {
  id: number;
  code: string;
  value: string;
  pendingApproval?: boolean;
  waitingForDisbursal?: boolean;
  active?: boolean;
  closedObligationsMet?: boolean;
}

export interface Loan {
  id: number;
  accountNo: string;
  externalId?: string;
  clientId: number;
  clientName?: string;
  loanProductId?: number;
  status: LoanStatus;
  currency: Currency;
  principal: number;
  approvedPrincipal?: number;
  summary?: {
    principalOutstanding?: number;
    totalOutstanding?: number;
    totalRepayment?: number;
  };
}

export interface Client {
  id: number;
  accountNo: string;
  externalId?: string;
  displayName: string;
  status?: { id: number; code: string; value: string };
}

export interface JournalEntry {
  id: number;
  officeId: number;
  glAccountId: number;
  glAccountName?: string;
  glAccountCode?: string;
  entryType: { id: number; code: string; value: string };
  amount: number;
  transactionId: string;
  loanTransactionId?: number;
  currency: Currency;
  reversed?: boolean;
  // Fineract returns [y, m, d] unless a dateFormat is requested
  transactionDate: number[] | string;
}

export interface JournalEntryFilter {
  loanId?: number;
  transactionId?: string;
  fromDate?: string | Date;
  toDate?: string | Date;
  offset?: number;
  limit?: number;
}

export interface Page<T> {
  totalFilteredRecords: number;
  pageItems: T[];
}

export interface RepaymentInput {
  date: string | Date;
  amount: number;
  /** goes on the loan transaction, used to tie it to a Stellar tx hash */
  externalId?: string;
  note?: string;
}

export interface CommandResult {
  officeId?: number;
  clientId?: number;
  loanId?: number;
  resourceId: number;
  /** echoes the externalId we sent, handy for matching Stellar tx hashes */
  resourceExternalId?: string;
  subResourceId?: number;
  changes?: Record<string, unknown>;
}
