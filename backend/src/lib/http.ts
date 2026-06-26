import type { Response } from "express";

/** Standard success envelope. */
export function ok(res: Response, data: unknown, meta?: unknown) {
  return res.json({ success: true, data, ...(meta ? { meta } : {}) });
}

/** Domain/HTTP error that maps to a JSON response. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
  static badRequest(msg: string, details?: unknown) { return new ApiError(400, msg, details); }
  static unauthorized(msg = "Unauthorized") { return new ApiError(401, msg); }
  static forbidden(msg = "Forbidden") { return new ApiError(403, msg); }
  static notFound(msg = "Not found") { return new ApiError(404, msg); }
}

/** Wrap async route handlers so thrown errors hit the error middleware. */
export function asyncHandler<T extends (...args: any[]) => Promise<any>>(fn: T) {
  return (req: any, res: any, next: any) => fn(req, res, next).catch(next);
}
