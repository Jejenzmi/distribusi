import type { Prisma } from "@prisma/client";

/** 1 poin per Rp 10.000 nilai transaksi. */
export const POINTS_PER_RUPIAH = 1 / 10000;

export function tierOf(lifetimePoints: number): "BRONZE" | "SILVER" | "GOLD" {
  if (lifetimePoints >= 500) return "GOLD";
  if (lifetimePoints >= 100) return "SILVER";
  return "BRONZE";
}

/**
 * Award loyalty points for a transaction amount. Auto-creates the account.
 * Must run inside a transaction. Returns points earned (0 if none).
 */
export async function awardPoints(
  tx: Prisma.TransactionClient,
  customerId: string,
  amount: number,
  note: string,
): Promise<number> {
  const earned = Math.floor(amount * POINTS_PER_RUPIAH);
  if (earned <= 0) return 0;

  const account = await tx.loyaltyAccount.upsert({
    where: { customerId },
    create: { customerId, points: earned, lifetimePoints: earned },
    update: { points: { increment: earned }, lifetimePoints: { increment: earned } },
  });
  await tx.loyaltyTransaction.create({
    data: { accountId: account.id, points: earned, type: "EARN", note },
  });
  return earned;
}
