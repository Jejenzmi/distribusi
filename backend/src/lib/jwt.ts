import jwt from "jsonwebtoken";
import { config } from "../config/index.js";

export interface TokenPayload {
  sub: string;
  username: string;
  role: string;
  permissions: string[];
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
