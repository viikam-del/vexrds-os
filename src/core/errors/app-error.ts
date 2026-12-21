export class AppError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(
    message: string,
    code = "INTERNAL_ERROR",
    statusCode = 500,
    details?: unknown
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.") {
    super(message, "UNAUTHORIZED", 401);
  }
}

export class PermissionError extends AppError {
  constructor(module: string, action: string) {
    super(
      `Missing permission: ${module}.${action}`,
      "FORBIDDEN",
      403,
      { module, action }
    );
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, "VALIDATION_ERROR", 400, details);
  }
}

export class NotFoundError extends AppError {
  constructor(entity = "Record") {
    super(`${entity} not found.`, "NOT_FOUND", 404);
  }
}

export class DuplicateError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, "DUPLICATE_FOUND", 409, details);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, "SCHEDULE_CONFLICT", 409, details);
  }
}

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string; details?: unknown };

export function httpStatusForErrorCode(code?: string): number {
  switch (code) {
    case "VALIDATION_ERROR":
      return 400;
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "DUPLICATE_FOUND":
    case "SCHEDULE_CONFLICT":
      return 409;
    default:
      return 500;
  }
}

export function toActionError(err: unknown): {
  ok: false;
  error: string;
  code: string;
  details?: unknown;
} {
  if (err instanceof AppError) {
    return {
      ok: false,
      error: err.message,
      code: err.code,
      details: err.details,
    };
  }
  const message =
    err instanceof Error ? err.message : "An unexpected error occurred.";
  return {
    ok: false,
    error: message,
    code: "INTERNAL_ERROR",
  };
}
