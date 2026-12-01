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
  /** only present when asked for with associations: ["transactions"] */
  transactions?: LoanTransaction[];
}

export interface LoanTransaction {
  id: number;
  type: { id: number; code: string; value: string; disbursement?: boolean; repayment?: boolean };
  date: number[];
  amount: number;
  externalId?: string;
  manuallyReversed?: boolean;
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
  officeId?: number;
  glAccountId: number;
  glAccountName?: string;
  glAccountCode?: string;
  entryType: { id: number; code: string; value: "DEBIT" | "CREDIT" | string };
  amount: number;
  /** "L12" for loan transaction 12, other letters for other kinds of transaction */
  transactionId: string;
  /** which loan (or savings account) the entry belongs to */
  entityType?: { id: number; code: string; value: string };
  entityId?: number;
  currency: Currency;
  reversed?: boolean;
  manualEntry?: boolean;
  // Fineract returns [y, m, d] unless a dateFormat is requested
  transactionDate: number[] | string;
}

export interface JournalEntryFilter {
  loanId?: number;
  /** only entries on this GL account, the id not the code */
  glAccountId?: number;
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

export type WebhookAction = "APPROVE" | "DISBURSE" | "REPAYMENT" | "WRITEOFF";

export interface HookEvent {
  entityName: string;
  actionName: string;
}

export interface Hook {
  id: number;
  name: string;
  displayName: string;
  isActive: boolean;
  events: HookEvent[];
  config: { fieldName: string; fieldValue: string }[];
}

export interface EnsureWebhookInput {
  /** how we recognise our own hook on later runs */
  displayName: string;
  /** must end in a slash, Fineract uses it as a base url */
  url: string;
  events?: HookEvent[];
}

export interface EnsureWebhookResult {
  id: number;
  created: boolean;
  updated: boolean;
}

/** What Fineract posts to a webhook. Fields beyond these exist, and some events leave out `response`. */
export interface HookPayload {
  entityName?: string;
  actionName?: string;
  clientId?: number;
  officeId?: number;
  request?: Record<string, unknown>;
  response?: {
    loanId?: number;
    clientId?: number;
    resourceId?: number;
    /** for a disbursement this is the transaction id */
    subResourceId?: number;
    resourceExternalId?: string;
    changes?: Record<string, unknown>;
  };
}

export interface GlAccount {
  id: number;
  name: string;
  glCode: string;
}
