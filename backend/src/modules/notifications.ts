import { Router } from "express";
import type { Request, Response } from "express";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler } from "../lib/http.js";
import { authenticate } from "../middleware/auth.js";
import { verifyAccess } from "../lib/jwt.js";
import { notifBus } from "../services/notify.js";

const router = Router();

// ── SSE realtime stream (auth via ?token= karena EventSource tak bisa set header) ──
router.get("/stream", (req: Request, res: Response) => {
  try {
    verifyAccess(String(req.query.token ?? ""));
  } catch {
    res.status(401).end();
    return;
  }
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // nginx: jangan buffer
  res.flushHeaders?.();
  res.write(`event: ready\ndata: ok\n\n`);

  const onNotify = (row: unknown) => res.write(`event: notify\ndata: ${JSON.stringify(row)}\n\n`);
  notifBus.on("notify", onNotify);
  const ping = setInterval(() => res.write(`event: ping\ndata: ${Date.now()}\n\n`), 25000);

  req.on("close", () => {
    clearInterval(ping);
    notifBus.off("notify", onNotify);
  });
});

// ── List + tandai dibaca (auth header) ──
router.use(authenticate);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
      prisma.notification.count({ where: { read: false } }),
    ]);
    ok(res, { items, unread });
  }),
);

router.post(
  "/read-all",
  asyncHandler(async (_req, res) => {
    await prisma.notification.updateMany({ where: { read: false }, data: { read: true } });
    ok(res, {});
  }),
);

export default router;
