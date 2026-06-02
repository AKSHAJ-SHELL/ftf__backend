export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }

  static badRequest(msg: string) {
    return new AppError(400, "bad_request", msg);
  }
  static unauthorized(msg: string) {
    return new AppError(401, "unauthorized", msg);
  }
  static forbidden(msg: string) {
    return new AppError(403, "forbidden", msg);
  }
  static conflict(msg: string) {
    return new AppError(409, "conflict", msg);
  }
  static internal(msg: string) {
    return new AppError(500, "internal", msg);
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
