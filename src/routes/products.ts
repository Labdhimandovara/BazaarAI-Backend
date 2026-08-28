import { Router, Request, Response } from "express";
import { commerceService } from "../services/commerce";

export const productsRouter = Router();

productsRouter.get("/search", async (req: Request, res: Response) => {
  try {
    const { query, category, maxPrice, deliveryDays, source } = req.query;

    const offers = await commerceService.searchProducts({
      query: typeof query === "string" ? query : undefined,
      category: typeof category === "string" ? category : undefined,
      maxPricePaise: typeof maxPrice === "string" ? parseInt(maxPrice, 10) : undefined,
      maxDeliveryDays: typeof deliveryDays === "string" ? parseInt(deliveryDays, 10) : undefined,
      source: typeof source === "string" ? source : undefined,
    });

    return res.json({ count: offers.length, offers });
  } catch (err: any) {
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});
