import { Router, Request, Response } from "express";
import { db } from "../lib/db";

export const merchantRouter = Router();

// GET /api/merchant/analytics
merchantRouter.get("/analytics", async (req: Request, res: Response) => {
  try {
    const totalTransactions = await db.transaction.count();
    const successfulTransactions = await db.transaction.count({ where: { status: "SUCCESS" } });
    const blockedTransactions = await db.transaction.count({ where: { status: "BLOCKED" } });
    const totalEvents = await db.commerceEvent.count();
    const totalProducts = await db.product.count();
    const totalOffers = await db.productOffer.count();

    const transactions = await db.transaction.findMany({
      where: { status: "SUCCESS" },
      select: { finalAmountPaise: true },
    });

    const gmvPaise = transactions.reduce((acc, t) => acc + t.finalAmountPaise, 0);

    return res.json({
      metrics: {
        totalTransactions,
        successfulTransactions,
        blockedTransactions,
        gmvINR: gmvPaise / 100,
        totalEvents,
        totalProducts,
        totalOffers,
      },
    });
  } catch (err: any) {
    console.error("Merchant analytics error:", err);
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});

// GET /api/merchant/catalog
merchantRouter.get("/catalog", async (req: Request, res: Response) => {
  try {
    const merchants = await db.merchant.findMany({
      include: {
        offers: {
          include: { product: true },
        },
      },
    });
    return res.json({ merchants });
  } catch (err: any) {
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});

// POST /api/merchant/config
merchantRouter.post("/config", async (req: Request, res: Response) => {
  try {
    const { merchantId, isActive, isRazorpayEnabled, bundleEnabled, discountEnabled } = req.body;
    if (!merchantId) {
      return res.status(400).json({ error: "MISSING_MERCHANT_ID" });
    }

    const updated = await db.merchant.update({
      where: { id: merchantId },
      data: {
        ...(typeof isActive === "boolean" && { isActive }),
        ...(typeof isRazorpayEnabled === "boolean" && { isRazorpayEnabled }),
        ...(typeof bundleEnabled === "boolean" && { bundleEnabled }),
        ...(typeof discountEnabled === "boolean" && { discountEnabled }),
      },
    });

    return res.json({ success: true, merchant: updated });
  } catch (err: any) {
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});
