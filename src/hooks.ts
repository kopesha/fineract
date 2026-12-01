import type { EnsureWebhookInput, Hook, HookEvent, HookPayload } from "./types.js";

export const DEFAULT_WEBHOOK_EVENTS: HookEvent[] = ["APPROVE", "DISBURSE", "REPAYMENT", "WRITEOFF"].map((a) => ({
  entityName: "LOAN",
  actionName: a,
}));

/** Fineract hands the payload url to an http client as a base url, so the path has to end in a slash. */
export function assertWebhookUrl(url: string): void {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`webhook url is not a valid url: ${url}`);
  }
  if (u.search || u.hash) throw new Error("webhook url cannot have a query string or fragment, put the secret in the path");
  if (!u.pathname.endsWith("/")) throw new Error("webhook url must end with a slash");
}

const eventKey = (e: HookEvent) => `${e.entityName}:${e.actionName}`;

export function sameEvents(a: HookEvent[], b: HookEvent[]): boolean {
  const ka = new Set(a.map(eventKey));
  const kb = new Set(b.map(eventKey));
  return ka.size === kb.size && [...ka].every((k) => kb.has(k));
}

export function webhookBody(input: EnsureWebhookInput) {
  return {
    // "name" picks the hook template, "Web" is the plain http post one
    name: "Web",
    displayName: input.displayName,
    isActive: true,
    events: input.events ?? DEFAULT_WEBHOOK_EVENTS,
    config: { "Payload URL": input.url, "Content Type": "json" },
  };
}

export function hookMatches(hook: Hook, input: EnsureWebhookInput): boolean {
  const url = hook.config.find((c) => c.fieldName === "Payload URL")?.fieldValue;
  return hook.isActive && url === input.url && sameEvents(hook.events, input.events ?? DEFAULT_WEBHOOK_EVENTS);
}

// webhooks come without a response for some events, so nothing here may assume one
export function loanIdFromHook(payload: HookPayload | undefined): number | undefined {
  const id = payload?.response?.loanId;
  return typeof id === "number" ? id : undefined;
}

/** For DISBURSE events: the id of the disbursement transaction on the loan. */
export function disbursementIdFromHook(payload: HookPayload | undefined): number | undefined {
  const id = payload?.response?.subResourceId;
  return typeof id === "number" ? id : undefined;
}

