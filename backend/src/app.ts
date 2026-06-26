import express from "express";
import cors from "cors";
import { config } from "./config/index.js";
import api from "./routes.js";
import { notFound, errorHandler } from "./middleware/error.js";

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: "2mb" }));

  app.get("/health", (_req, res) => res.json({ status: "ok", service: "erp-distribusi", time: new Date().toISOString() }));
  app.use("/api", api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
