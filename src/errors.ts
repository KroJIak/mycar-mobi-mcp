export class MyCarError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "MyCarError";
    this.code = code;
  }
}

export class NotAuthenticatedError extends MyCarError {
  constructor() {
    super(
      "NOT_AUTHENTICATED",
      "Not signed in to MyCar.Mobi. Ask the user to sign in: call mycar_auth_login (it opens a browser window) or run `mycar-mobi-mcp login`.",
    );
    this.name = "NotAuthenticatedError";
  }
}

export class ValidationError extends MyCarError {
  constructor(message: string) {
    super("VALIDATION_ERROR", message);
    this.name = "ValidationError";
  }
}

export class NotFoundError extends MyCarError {
  constructor(message: string) {
    super("NOT_FOUND", message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends MyCarError {
  constructor(message: string) {
    super("CONFLICT", message);
    this.name = "ConflictError";
  }
}

export class ApiError extends MyCarError {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super("API_ERROR", message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof MyCarError) return `${error.code}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return String(error);
}
