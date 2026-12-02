// Shared error type. The CLI maps `code` to an exit code, the API to an HTTP status (spec T0.2).

export class ActionTrackError extends Error {
  /**
   * @param {"INVALID_INPUT"|"NOT_FOUND"|"AMBIGUOUS_OWNER"|"STORE_ERROR"|"GMAIL_ERROR"} code
   * @param {string} message
   * @param {object} [details] extra data for API responses (e.g. candidates)
   */
  constructor(code, message, details = undefined) {
    super(message);
    this.name = "ActionTrackError";
    this.code = code;
    this.details = details;
  }
}

export const EXIT_CODES = {
  INVALID_INPUT: 1,
  NOT_FOUND: 1,
  AMBIGUOUS_OWNER: 1,
  STORE_ERROR: 2,
  GMAIL_ERROR: 3,
};

export const HTTP_STATUS = {
  INVALID_INPUT: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  AMBIGUOUS_OWNER: 409,
  STORE_ERROR: 500,
  GMAIL_ERROR: 502,
};

export const UNEXPECTED_EXIT_CODE = 70;

export function exitCodeFor(err) {
  return err instanceof ActionTrackError ? (EXIT_CODES[err.code] ?? 1) : UNEXPECTED_EXIT_CODE;
}

export function httpStatusFor(err) {
  return err instanceof ActionTrackError ? (HTTP_STATUS[err.code] ?? 500) : 500;
}

export const invalidInput = (msg, details) => new ActionTrackError("INVALID_INPUT", msg, details);
export const notFound = (msg, details) => new ActionTrackError("NOT_FOUND", msg, details);
export const storeError = (msg, details) => new ActionTrackError("STORE_ERROR", msg, details);
export const gmailError = (msg, details) => new ActionTrackError("GMAIL_ERROR", msg, details);
