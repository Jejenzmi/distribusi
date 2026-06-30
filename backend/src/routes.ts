import { Router } from "express";
import { prisma } from "./lib/prisma.js";
import { authenticate } from "./middleware/auth.js";
import authModule from "./modules/auth.js";
import notificationsModule from "./modules/notifications.js";
import settingsModule from "./modules/settings.js";
import regionsModule from "./modules/regions.js";
import correctionsModule from "./modules/corrections.js";
import quotationsModule from "./modules/quotations.js";
import requisitionsModule from "./modules/requisitions.js";
import masterModule from "./modules/master.js";
import inventoryModule from "./modules/inventory.js";
import salesModule from "./modules/sales.js";
import purchasingModule from "./modules/purchasing.js";
import returnsModule from "./modules/returns.js";
import taxModule from "./modules/tax.js";
import riskModule from "./modules/risk.js";
import logisticsModule from "./modules/logistics.js";
import assetModule from "./modules/asset.js";
import crmModule from "./modules/crm.js";
import sfaModule from "./modules/sfa.js";
import legalModule from "./modules/legal.js";
import transferModule from "./modules/transfer.js";
import periodModule from "./modules/period.js";
import biModule from "./modules/bi.js";
import wmsModule from "./modules/wms.js";
import purchaseReturnModule from "./modules/purchaseReturn.js";
import principalClaimsModule from "./modules/principalClaims.js";
import portalModule from "./modules/portal.js";
import financeModule from "./modules/finance.js";
import reportsModule from "./modules/reports.js";
import adminModule from "./modules/admin.js";

const api = Router();

api.use("/auth", authModule);
api.use("/portal", portalModule); // self-service mitra (auth portal tersendiri)
api.use("/notifications", notificationsModule); // SSE /stream auth via query token

// Health publik (untuk monitoring/healthcheck VPS) — sebelum authenticate.
api.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "up", time: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: "degraded", db: "down" });
  }
});

// Everything below requires a valid admin token.
api.use(authenticate);
api.use("/master", masterModule);
api.use("/inventory", inventoryModule);
api.use("/sales", salesModule);
api.use("/purchasing", purchasingModule);
api.use("/returns", returnsModule);
api.use("/purchase-returns", purchaseReturnModule);
api.use("/principal-claims", principalClaimsModule);
api.use("/tax", taxModule);
api.use("/risk", riskModule);
api.use("/logistics", logisticsModule);
api.use("/assets", assetModule);
api.use("/crm", crmModule);
api.use("/sfa", sfaModule);
api.use("/legal", legalModule);
api.use("/transfers", transferModule);
api.use("/finance/periods", periodModule);
api.use("/bi", biModule);
api.use("/wms", wmsModule);
api.use("/finance", financeModule);
api.use("/reports", reportsModule);
api.use("/admin", adminModule);
api.use("/settings", settingsModule);
api.use("/regions", regionsModule);
api.use("/finance/corrections", correctionsModule);
api.use("/sales/quotations", quotationsModule);
api.use("/purchasing/requisitions", requisitionsModule);

export default api;
