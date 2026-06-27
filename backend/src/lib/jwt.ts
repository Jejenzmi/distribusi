import jwt from "jsonwebtoken";
import { config } from "../config/index.js";

export interface TokenPayload {
  sub: string;
  username: string;
  role: string;
  permissions: string[];
  salesmanId?: string | null;
}

export function signAccess(payload: TokenPayload): string {
  return jwt.sign(payload, config.jwt.accessSecret, { expiresIn: config.jwt.accessTtl } as jwt.SignOptions);
}

export function signRefresh(sub: string): string {
  return jwt.sign({ sub }, config.jwt.refreshSecret, { expiresIn: config.jwt.refreshTtl } as jwt.SignOptions);
}

export function verifyAccess(token: string): TokenPayload {
  return jwt.verify(token, config.jwt.accessSecret) as TokenPayload;
}

export function verifyRefresh(token: string): { sub: string } {
  return jwt.verify(token, config.jwt.refreshSecret) as { sub: string };
}

export interface PortalTokenPayload {
  sub: string;
  kind: "portal";
  partnerType: "CUSTOMER" | "VENDOR";
  partnerId: string;
  name: string;
}

export function signPortal(payload: PortalTokenPayload): string {
  return jwt.sign(payload, config.jwt.portalSecret, { expiresIn: "12h" } as jwt.SignOptions);
}

export function verifyPortal(token: string): PortalTokenPayload {
  const p = jwt.verify(token, config.jwt.portalSecret) as PortalTokenPayload;
  if (p.kind !== "portal") throw new Error("Not a portal token");
  return p;
}
