import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { ApiError } from "../lib/http.js";

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ success: false, error: "Route not found" });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, error: err.message, details: err.details });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({ success: false, error: "Validation failed", details: err.flatten() });
  }
  // Prisma unique constraint
  const e = err as { code?: string; meta?: unknown };
  if (e?.code === "P2002") {
    return res.status(409).json({ success: false, error: "Duplicate value", details: e.meta });
  }
  if (e?.code === "P2025") {
    return res.status(404).json({ success: false, error: "Record not found" });
  }
  console.error("[unhandled]", err);
  res.status(500).json({ success: false, error: "Internal server error" });
}
