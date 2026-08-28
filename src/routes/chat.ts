import { Router, Request, Response } from "express";
import { z } from "zod";
import { parseIntentFromConversation, ChatMessage } from "../services/intent";
import { commerceService, SearchParams } from "../services/commerce";
import { rankProducts } from "../services/scoring";
import { recordAuditEvent } from "../services/audit";
import { filterEligibleProducts } from "../services/eligibility";
import { recordCommerceEvent } from "../services/events";
import { generateCrossSells } from "../services/growth";

export const chatRouter = Router();

const chatRequestSchema = z.object({
  message: z.string().min(1, "Message cannot be empty"),
  history: z.array(
    z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string(),
    })
  ).default([]),
  sessionId: z.string().optional(),
  correlationId: z.string().optional(),
  useSampleData: z.boolean().optional(),
});

chatRouter.post("/", async (req: Request, res: Response) => {
  try {
    const validation = chatRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: "INVALID_PARAMETERS",
        message: "Validation failed.",
        details: validation.error.flatten(),
      });
    }

    const { message, history, useSampleData } = validation.data;
    const correlationId = validation.data.correlationId || validation.data.sessionId || `bazaar_${Math.random().toString(36).substring(2, 10)}`;

    // 1. Parse intent
    const result = await parseIntentFromConversation(message, history as ChatMessage[]);

    // 2. Handle clarification
    if (!result.isComplete) {
      await recordAuditEvent({
        correlationId,
        eventType: "AI_INTENT_PARSED",
        outcome: "FAILURE",
        metadata: {
          message: "Clarification requested from user.",
          clarificationQuestion: result.clarificationQuestion,
        },
      });

      return res.json({
        type: "clarification",
        question: result.clarificationQuestion || "Could you specify what product category and budget you are looking for?",
        correlationId,
      });
    }

    const intent = result.extractedIntent;
    if (!intent) {
      return res.status(500).json({
        error: "INTENT_EXTRACTION_FAILED",
        message: "Successfully completed parsing but intent payload was missing.",
      });
    }

    await recordAuditEvent({
      correlationId,
      eventType: "AI_INTENT_PARSED",
      outcome: "SUCCESS",
      metadata: {
        category: intent.category,
        budget: intent.maxBudgetPaise,
        objective: intent.objective,
        delivery: intent.maxDeliveryDays,
        source: intent.sourcePreference,
      },
    });

    // 3. Search parameters
    const providerStatuses: Record<string, string> = {};
    const searchParams: SearchParams = {
      query: intent.query || undefined,
      category: intent.category || undefined,
      maxPricePaise: intent.maxBudgetPaise || undefined,
      maxDeliveryDays: intent.maxDeliveryDays || undefined,
      source: intent.sourcePreference ? intent.sourcePreference.toUpperCase() : undefined,
      useSampleData: useSampleData !== undefined ? useSampleData : true,
      providerStatuses,
    };

    await recordCommerceEvent({
      eventType: "SEARCH_PERFORMED",
      sessionId: correlationId,
      source: searchParams.source,
      metadata: {
        query: searchParams.query,
        category: searchParams.category,
        maxPricePaise: searchParams.maxPricePaise,
        maxDeliveryDays: searchParams.maxDeliveryDays,
      },
    });

    const offers = await commerceService.searchProducts(searchParams);

    await recordCommerceEvent({
      eventType: "PRODUCTS_FOUND",
      sessionId: correlationId,
      source: searchParams.source,
      metadata: {
        query: searchParams.query,
        category: searchParams.category,
        resultCount: offers.length,
      },
    });

    await recordAuditEvent({
      correlationId,
      eventType: "PRODUCT_SEARCHED",
      outcome: "SUCCESS",
      metadata: {
        query: searchParams.query,
        category: searchParams.category,
        resultCount: offers.length,
      },
    });

    // 4. Rank and Score
    const scoringIntent = {
      query: intent.query || "",
      keywords: intent.preferences.length > 0 ? intent.preferences : (intent.query ? intent.query.split(" ") : []),
      maxBudgetINR: intent.maxBudgetPaise ? intent.maxBudgetPaise / 100 : undefined,
      category: intent.category || undefined,
    };

    const eligibleOffers = filterEligibleProducts(offers, intent);
    const rankedOffers = rankProducts(eligibleOffers, scoringIntent, intent.objective);

    let crossSells: any[] = [];
    if (rankedOffers.length > 0) {
      const winner = rankedOffers[0];
      crossSells = await generateCrossSells(winner.offer, intent.maxBudgetPaise || null, eligibleOffers);

      await recordCommerceEvent({
        eventType: "PRODUCT_RECOMMENDED",
        sessionId: correlationId,
        source: winner.offer.source,
        offerId: winner.offer.offerId,
        productId: winner.offer.canonicalProductId,
        merchantId: winner.offer.merchantId,
        amount: winner.offer.pricePaise + winner.offer.shippingCostPaise,
        metadata: {
          score: winner.scoreBreakdown.overallScore,
          objective: intent.objective,
        },
      });

      await recordAuditEvent({
        correlationId,
        eventType: "PRODUCT_RECOMMENDED",
        outcome: "SUCCESS",
        productId: winner.offer.canonicalProductId,
        offerId: winner.offer.offerId,
        merchantId: winner.offer.merchantId,
        amount: winner.offer.pricePaise + winner.offer.shippingCostPaise,
        metadata: {
          score: winner.scoreBreakdown.overallScore,
          objective: intent.objective,
          reason: winner.scoreBreakdown.reasons[0],
          crossSellOffered: crossSells.length > 0,
        },
      });
    }

    return res.json({
      type: "recommendations",
      intent,
      correlationId,
      providerStatuses,
      crossSells,
      recommendations: rankedOffers.map((ro) => ({
        offerId: ro.offer.offerId,
        productName: ro.offer.productName,
        brand: ro.offer.brand,
        category: ro.offer.category,
        description: ro.offer.description,
        attributes: ro.offer.attributes,
        merchantId: ro.offer.merchantId,
        merchantName: ro.offer.merchantName,
        isMerchantActive: ro.offer.isMerchantActive,
        isRazorpayEnabled: ro.offer.isRazorpayEnabled,
        source: ro.offer.source,
        pricePaise: ro.offer.pricePaise,
        currency: ro.offer.currency,
        originalPricePaise: ro.offer.originalPricePaise,
        originalCurrency: ro.offer.originalCurrency,
        displayPricePaise: ro.offer.displayPricePaise,
        displayShippingCostPaise: ro.offer.displayShippingCostPaise,
        displayCurrency: ro.offer.displayCurrency,
        fxRate: ro.offer.fxRate,
        fxRateDate: ro.offer.fxRateDate,
        fxError: ro.offer.fxError,
        shippingCostPaise: ro.offer.shippingCostPaise,
        deliveryEstimate: ro.offer.deliveryEstimate,
        sellerRating: ro.offer.sellerRating,
        discount: ro.offer.discount,
        availability: ro.offer.availability,
        productUrl: ro.offer.productUrl,
        imageUrl: ro.offer.imageUrl,
        priceFetchedAt: ro.offer.priceFetchedAt,
        scoreBreakdown: ro.scoreBreakdown,
      })),
    });
  } catch (error: any) {
    console.error("Chat API Router Error:", error);
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: error.message || "An unexpected error occurred inside the chat router.",
    });
  }
});
