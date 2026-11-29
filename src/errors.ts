export interface FineractFieldError {
  parameterName?: string;
  userMessageGlobalisationCode?: string;
  defaultUserMessage?: string;
  developerMessage?: string;
}

export class FineractError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly errors: FineractFieldError[] = [],
    public readonly body: unknown = undefined,
  ) {
    super(message);
    this.name = "FineractError";
  }
}
