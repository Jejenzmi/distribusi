import type { Request, Response, NextFunction } from "express";
import { verifyAccess, type TokenPayload } from "../lib/jwt.js";
import { ApiError } from "../lib/http.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

/** Require a valid access token; attaches req.user. */
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw ApiError.unauthorized("Missing bearer token");
  try {
    const payload = verifyAccess(header.slice(7));
    if ((payload as any).kind) throw new Error("non-admin token"); // tolak token portal dll
    req.user = payload;
    next();
  } catch {
    throw ApiError.unauthorized("Invalid or expired token");
  }
}

/** Require one of the given permission codes (admin role bypasses). */
export function requirePermission(...codes: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();
    if (user.role === "admin") return next();
    const has = codes.some((c) => user.permissions.includes(c));
    if (!has) throw ApiError.forbidden(`Requires permission: ${codes.join(" or ")}`);
    next();
  };
}
