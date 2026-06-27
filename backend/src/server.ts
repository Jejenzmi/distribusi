import { createApp } from "./app.js";
import { config } from "./config/index.js";
import { prisma } from "./lib/prisma.js";
import { ensureBucket } from "./services/storage.js";

const app = createApp();
ensureBucket();

const server = app.listen(config.port, () => {
  console.log(`\n  ERP Distribusi API → http://localhost:${config.port}`);
  console.log(`  Health             → http://localhost:${config.port}/health\n`);
});

async function shutdown() {
  console.log("\nShutting down...");
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
