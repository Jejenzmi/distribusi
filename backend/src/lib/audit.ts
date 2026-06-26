import { prisma } from "./prisma.js";

/** Fire-and-forget audit log. Never throws into the request path. */
export async function audit(params: {
  userId?: string;
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        before: params.before as any,
        after: params.after as any,
        ip: params.ip,
      },
    });
  } catch (e) {
    console.error("[audit] failed", e);
  }
}
