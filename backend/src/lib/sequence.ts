import type { Prisma } from "@prisma/client";

/**
 * Generate a sequential document number like PO-2026-00001.
 * Uses the DocSequence table inside the current transaction for atomicity.
 */
export async function nextDocNumber(
  tx: Prisma.TransactionClient,
  key: string,
  prefix: string,
): Promise<string> {
  const seq = await tx.docSequence.upsert({
    where: { key },
    create: { key, prefix, next: 2 },
    update: { next: { increment: 1 } },
  });
  // Both branches leave `next` one past the reserved number, so current = next - 1.
  const current = seq.next - 1;
  return `${prefix}-${String(current).padStart(5, "0")}`;
}
