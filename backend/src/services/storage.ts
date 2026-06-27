import { Client } from "minio";
import { Readable } from "node:stream";

const BUCKET = "erp-pod";

// MINIO_ENDPOINT format: "host:port" (mis. minio:9000). Kosong = storage nonaktif (dev).
const endpoint = process.env.MINIO_ENDPOINT ?? "";
const [host, portStr] = endpoint.split(":");

export const storageEnabled = !!endpoint && !!process.env.MINIO_ACCESS_KEY;

const client = storageEnabled
  ? new Client({
      endPoint: host,
      port: portStr ? Number(portStr) : 9000,
      useSSL: false,
      accessKey: process.env.MINIO_ACCESS_KEY!,
      secretKey: process.env.MINIO_SECRET_KEY!,
    })
  : null;

/** Pastikan bucket ada (dipanggil saat boot, gagal pelan-pelan di dev). */
export async function ensureBucket() {
  if (!client) return;
  try {
    const exists = await client.bucketExists(BUCKET);
    if (!exists) await client.makeBucket(BUCKET);
    console.log(`[storage] MinIO bucket "${BUCKET}" siap`);
  } catch (e) {
    console.error("[storage] gagal menyiapkan bucket:", (e as Error).message);
  }
}

export async function putObject(objectName: string, buffer: Buffer, contentType: string) {
  if (!client) throw new Error("Storage (MinIO) belum dikonfigurasi");
  await client.putObject(BUCKET, objectName, buffer, buffer.length, { "Content-Type": contentType });
  return objectName;
}

export async function getObjectStream(objectName: string): Promise<Readable> {
  if (!client) throw new Error("Storage (MinIO) belum dikonfigurasi");
  return client.getObject(BUCKET, objectName);
}

export async function statObject(objectName: string) {
  if (!client) throw new Error("Storage (MinIO) belum dikonfigurasi");
  return client.statObject(BUCKET, objectName);
}
