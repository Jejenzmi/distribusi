import { EventEmitter } from "node:events";
import { prisma } from "../lib/prisma.js";

export const notifBus = new EventEmitter();
notifBus.setMaxListeners(200);

export interface NotifyInput {
  userId?: string | null; // null = broadcast
  type: string;
  title: string;
  message: string;
  link?: string;
}

/** Buat notifikasi (simpan DB) + push realtime ke klien yang terhubung (SSE). */
export async function notify(n: NotifyInput) {
  try {
    const row = await prisma.notification.create({
      data: { userId: n.userId ?? null, type: n.type, title: n.title, message: n.message, link: n.link },
    });
    notifBus.emit("notify", row);
    return row;
  } catch (e) {
    console.error("[notify] gagal:", (e as Error).message);
  }
}
