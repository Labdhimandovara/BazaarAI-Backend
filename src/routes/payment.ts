import { Router, Request, Response } from "express";
import { z } from "zod";
import { db } from "../lib/db";
import { evaluatePurchasePolicy } from "../services/policy";
import { recordAuditEvent } from "../services/audit";
import { recordCommerceEvent } from "../services/events";
import { getUsdToInrRate } from "../services/currency";
import { createRazorpayOrderServer, verifyRazorpaySignatureServer } from "../lib/razorpay";

export const paymentRouter = Router();

const prepareRequestSchema = z.object({
  offerId: z.string().optional(),
  quantity: z.number().int().positive().default(1),
  basket: z.array(z.object({
    offerId: z.string(),
    quantity: z.number().int().positive().default(1)
  })).optional(),
  policyId: z.string().default("default-policy"),
  correlationId: z.string().optional(),
}).refine(data => data.offerId || (data.basket && data.basket.length > 0), {
  message: "Either offerId or a non-empty basket is required"
});

// 1. POST /api/payment/prepare
paymentRouter.post("/prepare", async (req: Request, res: Response) => {
  try {
    const validation = prepareRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: "INVALID_PARAMETERS",
        message: "Validation failed.",
        details: validation.error.flatten(),
      });
    }

    const { policyId } = validation.data;
    const correlationId = validation.data.correlationId || `bazaar_${Math.random().toString(36).substring(2, 10)}`;

    const requestedItems = validation.data.basket && validation.data.basket.length > 0
      ? validation.data.basket
      : [{ offerId: validation.data.offerId!, quantity: validation.data.quantity }];

    const anchorItem = requestedItems[0];
    const offerIds = requestedItems.map(item => item.offerId);

    const offers = await db.productOffer.findMany({
      where: { id: { in: offerIds } },
      include: { product: true },
    });

    if (offers.length !== requestedItems.length) {
      return res.status(404).json({
        error: "OFFER_NOT_FOUND",
        message: "One or more specified product offers could not be found.",
      });
    }

    const policy = await db.purchasePolicy.findUnique({
      where: { id: policyId },
    });

    if (!policy) {
      return res.status(404).json({
        error: "POLICY_NOT_FOUND",
        message: "The specified purchase policy could not be found.",
      });
    }

    const parseDeliveryDays = (est: string): number => {
      const cleaned = est.toLowerCase();
      if (cleaned.includes("same day") || cleaned.includes("0 day")) return 0;
      const match = cleaned.match(/(\d+)\s*day/);
      return match ? parseInt(match[1]) : 7;
    };

    let maxDeliveryDays = 0;
    let totalPaise = 0;
    const approvalItemsData = [];
    const anchorOffer = offers.find(o => o.id === anchorItem.offerId)!;

    for (const reqItem of requestedItems) {
      const offer = offers.find(o => o.id === reqItem.offerId)!;
      const deliveryDays = parseDeliveryDays(offer.deliveryEstimate);
      if (deliveryDays > maxDeliveryDays) maxDeliveryDays = deliveryDays;

      const itemTotal = offer.pricePaise * reqItem.quantity + offer.shippingCostPaise;
      totalPaise += itemTotal;

      approvalItemsData.push({
        offerId: offer.id,
        productId: offer.productId,
        merchantId: offer.merchantId,
        source: offer.source,
        quantity: reqItem.quantity,
        unitPricePaise: offer.pricePaise,
        shippingCostPaise: offer.shippingCostPaise,
        totalPaise: itemTotal
      });
    }

    let userRequestedBudget: number | null = null;
    if (correlationId) {
      const aiIntentEvent = await db.auditTrail.findFirst({
        where: {
          sessionId: correlationId,
          eventType: "AI_INTENT_PARSED",
        },
      });

      if (aiIntentEvent && aiIntentEvent.metadata) {
        try {
          const meta = JSON.parse(aiIntentEvent.metadata);
          if (typeof meta.budget === "number") {
            userRequestedBudget = meta.budget;
          } else if (typeof meta.maxBudgetPaise === "number") {
            userRequestedBudget = meta.maxBudgetPaise;
          }
        } catch (err) {
          console.error("Failed to parse AI intent audit metadata:", err);
        }
      }
    }

    const accountPolicyMaximum = policy.maxAmountPaise;
    const effectiveLimit = userRequestedBudget !== null && userRequestedBudget !== undefined
      ? Math.min(userRequestedBudget, accountPolicyMaximum)
      : accountPolicyMaximum;

    let policyTotalPaise = totalPaise;
    let policyProductPricePaise = anchorOffer.pricePaise;
    let policyShippingPaise = anchorOffer.shippingCostPaise;
    let policyCurrency = anchorOffer.currency;

    if (anchorOffer.currency.toUpperCase() === "USD") {
      const fxData = await getUsdToInrRate();
      if (fxData && fxData.rate) {
        policyProductPricePaise = Math.round(anchorOffer.pricePaise * fxData.rate);
        policyShippingPaise = Math.round(anchorOffer.shippingCostPaise * fxData.rate);
        policyTotalPaise = 0;
        for (const reqItem of requestedItems) {
          const offer = offers.find(o => o.id === reqItem.offerId)!;
          const itemTotalUSD = offer.pricePaise * reqItem.quantity + offer.shippingCostPaise;
          policyTotalPaise += Math.round(itemTotalUSD * fxData.rate);
        }
        policyCurrency = "INR";
      }
    }

    const evaluation = evaluatePurchasePolicy({
      productId: anchorOffer.productId,
      offerId: anchorOffer.id,
      merchantId: anchorOffer.merchantId,
      quantity: requestedItems.reduce((sum, item) => sum + item.quantity, 0),
      productPricePaise: policyProductPricePaise,
      shippingPaise: policyShippingPaise,
      totalPaise: policyTotalPaise,
      currency: policyCurrency,
      policy: {
        id: policy.id,
        name: policy.name,
        maxAmountPaise: effectiveLimit,
        currency: policy.currency,
        allowedMerchants: policy.allowedMerchants,
        blockedCategories: policy.blockedCategories,
        maxQuantity: policy.maxQuantity,
        expiresAt: policy.expiresAt,
      },
      deliveryEstimateDays: maxDeliveryDays,
    });

    await recordAuditEvent({
      correlationId,
      eventType: "PURCHASE_POLICY_EVALUATED",
      outcome: evaluation.allowed ? "SUCCESS" : "BLOCKED",
      productId: anchorOffer.productId,
      offerId: anchorOffer.id,
      merchantId: anchorOffer.merchantId,
      amount: totalPaise,
      currency: anchorOffer.currency,
      metadata: {
        itemCount: requestedItems.length,
        checks: evaluation.checks.map(c => ({ name: c.name, passed: c.passed, limit: c.limit })),
        reasons: evaluation.reasons,
      },
    });

    if (evaluation.allowed) {
      const expirationDate = new Date();
      expirationDate.setMinutes(expirationDate.getMinutes() + 15);

      const approval = await db.purchaseApproval.create({
        data: {
          sessionId: anchorOffer.id,
          productId: anchorOffer.productId,
          merchantId: anchorOffer.merchantId,
          approvedAmountPaise: totalPaise,
          currency: anchorOffer.currency,
          quantity: anchorItem.quantity,
          status: "PENDING",
          expiresAt: expirationDate,
          items: {
            create: approvalItemsData
          }
        },
      });

      await recordAuditEvent({
        correlationId,
        eventType: "PURCHASE_PREPARED",
        outcome: "SUCCESS",
        approvalId: approval.id,
        productId: anchorOffer.productId,
        offerId: anchorOffer.id,
        merchantId: anchorOffer.merchantId,
        amount: totalPaise,
        currency: anchorOffer.currency,
        metadata: {
          expiresAt: approval.expiresAt,
          basketCount: requestedItems.length
        },
      });

      return res.json({
        allowed: true,
        correlationId,
        userRequestedBudget,
        accountPolicyMaximum,
        effectiveLimit,
        totalPaise,
        approvalId: approval.id,
        approval: {
          id: approval.id,
          offerId: anchorOffer.id,
          productId: approval.productId,
          merchantId: approval.merchantId,
          quantity: approval.quantity,
          approvedAmountPaise: approval.approvedAmountPaise,
          currency: approval.currency,
          policyVersion: evaluation.policyVersion,
          expiresAt: approval.expiresAt,
          status: approval.status,
        },
        checks: evaluation.checks,
      });
    } else {
      await recordAuditEvent({
        correlationId,
        eventType: "PURCHASE_BLOCKED",
        outcome: "BLOCKED",
        productId: anchorOffer.productId,
        offerId: anchorOffer.id,
        merchantId: anchorOffer.merchantId,
        amount: totalPaise,
        currency: anchorOffer.currency,
        metadata: {
          reasons: evaluation.reasons,
        },
      });

      return res.json({
        allowed: false,
        correlationId,
        userRequestedBudget,
        accountPolicyMaximum,
        effectiveLimit,
        totalPaise,
        reasons: evaluation.reasons,
        checks: evaluation.checks,
      });
    }
  } catch (error: any) {
    console.error("Payment Prepare Error:", error);
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: error.message || "An error occurred while preparing purchase authorization.",
    });
  }
});

// 2. POST /api/payment/approve
paymentRouter.post("/approve", async (req: Request, res: Response) => {
  try {
    const { approvalId, correlationId = `bazaar_${Math.random().toString(36).substring(2, 10)}` } = req.body;
    if (!approvalId) {
      return res.status(400).json({ error: "INVALID_PARAMETERS", message: "Approval ID is required." });
    }

    const approval = await db.purchaseApproval.findUnique({
      where: { id: approvalId },
      include: { items: true },
    });

    if (!approval) {
      return res.status(404).json({ error: "APPROVAL_NOT_FOUND", message: "The specified purchase approval could not be found." });
    }

    const now = new Date();
    if (approval.expiresAt < now) {
      await db.purchaseApproval.update({ where: { id: approval.id }, data: { status: "EXPIRED" } });
      return res.status(403).json({ error: "APPROVAL_EXPIRED", status: "EXPIRED", message: "The purchase approval window has expired." });
    }

    const items = approval.items.length > 0 ? approval.items : [{ offerId: approval.sessionId, quantity: approval.quantity }];
    let currentTotalPaise = 0;

    for (const item of items) {
      const offer = await db.productOffer.findUnique({ where: { id: item.offerId } });
      if (!offer) {
        return res.status(404).json({ error: "OFFER_NOT_FOUND", message: "One of the original product offers is no longer available." });
      }
      currentTotalPaise += offer.pricePaise * item.quantity + offer.shippingCostPaise;
    }

    // Price spike check
    if (currentTotalPaise > approval.approvedAmountPaise) {
      await db.purchaseApproval.update({
        where: { id: approval.id },
        data: {
          status: "INVALIDATED",
          invalidatedAt: now,
          invalidationReason: "Price spike detected during approval confirmation.",
        },
      });

      await recordAuditEvent({
        correlationId,
        eventType: "PURCHASE_APPROVAL_BLOCKED",
        outcome: "BLOCKED",
        approvalId: approval.id,
        productId: approval.productId,
        merchantId: approval.merchantId,
        amount: currentTotalPaise,
        currency: approval.currency,
        metadata: {
          approvedAmountPaise: approval.approvedAmountPaise,
          currentAmountPaise: currentTotalPaise,
          reason: "Price spike detected.",
        },
      });

      return res.json({
        allowed: false,
        status: "INVALIDATED",
        reason: "Current price no longer satisfies the approved purchase policy.",
        approvedAmountPaise: approval.approvedAmountPaise,
        currentAmountPaise: currentTotalPaise,
      });
    }

    const updatedApproval = await db.purchaseApproval.update({
      where: { id: approval.id },
      data: {
        status: "APPROVED",
        approvedAt: now,
      },
    });

    await recordAuditEvent({
      correlationId,
      eventType: "PURCHASE_APPROVED",
      outcome: "SUCCESS",
      approvalId: approval.id,
      productId: approval.productId,
      merchantId: approval.merchantId,
      amount: currentTotalPaise,
      currency: approval.currency,
      metadata: {
        approvedAmountPaise: approval.approvedAmountPaise,
      },
    });

    return res.json({
      allowed: true,
      status: "APPROVED",
      approval: updatedApproval,
      approvedAmountPaise: approval.approvedAmountPaise,
      currentAmountPaise: currentTotalPaise,
    });
  } catch (error: any) {
    console.error("Payment Approve Error:", error);
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: error.message || "An error occurred while confirming purchase approval.",
    });
  }
});

// 3. POST /api/payment/checkout
paymentRouter.post("/checkout", async (req: Request, res: Response) => {
  try {
    const { approvalId, correlationId = `bazaar_${Math.random().toString(36).substring(2, 10)}` } = req.body;
    if (!approvalId) {
      return res.status(400).json({ error: "INVALID_PARAMETERS", message: "Approval ID is required" });
    }

    const approval = await db.purchaseApproval.findUnique({
      where: { id: approvalId },
      include: { items: true }
    });

    if (!approval) {
      return res.status(404).json({ error: "APPROVAL_NOT_FOUND", message: "The specified purchase approval could not be found." });
    }

    const now = new Date();
    if (approval.expiresAt < now) {
      await db.purchaseApproval.update({ where: { id: approval.id }, data: { status: "EXPIRED" } });
      return res.status(403).json({ error: "APPROVAL_EXPIRED", message: "The purchase approval window has expired." });
    }

    let dbItems = approval.items.length > 0 ? approval.items : [{ offerId: approval.sessionId, quantity: approval.quantity }];
    let currentTotalPaise = 0;

    for (const item of dbItems) {
      const offer = await db.productOffer.findUnique({ where: { id: item.offerId } });
      if (!offer) {
        return res.status(404).json({ error: "OFFER_NOT_FOUND", message: "One of the original product offers is no longer available." });
      }
      currentTotalPaise += offer.pricePaise * item.quantity + offer.shippingCostPaise;
    }

    // Price spike check
    if (currentTotalPaise > approval.approvedAmountPaise) {
      await db.purchaseApproval.update({
        where: { id: approval.id },
        data: {
          status: "INVALIDATED",
          invalidatedAt: now,
          invalidationReason: "Price spike detected during checkout initialization.",
        },
      });

      await recordAuditEvent({
        correlationId,
        eventType: "RAZORPAY_CHECKOUT_BLOCKED",
        outcome: "BLOCKED",
        approvalId: approval.id,
        productId: approval.productId,
        merchantId: approval.merchantId,
        amount: currentTotalPaise,
        currency: approval.currency,
        metadata: {
          approvedAmountPaise: approval.approvedAmountPaise,
          currentAmountPaise: currentTotalPaise,
          reason: "Price spike detected.",
        },
      });

      return res.json({
        allowed: false,
        reason: "Current price no longer satisfies the approved purchase policy.",
        currentAmountPaise: currentTotalPaise,
      });
    }

    const orderReceipt = `receipt_app_${approval.id.slice(0, 10)}_${Date.now().toString().slice(-6)}`;
    const razorpayOrder = await createRazorpayOrderServer({
      amount: currentTotalPaise,
      currency: approval.currency,
      receipt: orderReceipt,
      notes: {
        approvalId: approval.id,
        productId: approval.productId,
        merchantId: approval.merchantId,
      },
    });

    const transaction = await db.transaction.create({
      data: {
        purchaseApprovalId: approval.id,
        razorpayOrderId: razorpayOrder.id,
        approvedAmountPaise: approval.approvedAmountPaise,
        finalAmountPaise: currentTotalPaise,
        currency: approval.currency,
        status: "INITIATED",
      },
    });

    await recordAuditEvent({
      correlationId,
      eventType: "RAZORPAY_ORDER_CREATED",
      outcome: "SUCCESS",
      approvalId: approval.id,
      transactionId: transaction.id,
      productId: approval.productId,
      merchantId: approval.merchantId,
      amount: currentTotalPaise,
      currency: approval.currency,
      metadata: { orderId: razorpayOrder.id },
    });

    return res.json({
      allowed: true,
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      keyId: process.env.RAZORPAY_KEY_ID || "your-razorpay-key-id-here",
    });
  } catch (error: any) {
    console.error("Razorpay Checkout Endpoint Error:", error);
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: error.message || "An error occurred while setting up payment order.",
    });
  }
});

// 3. POST /api/payment/verify
paymentRouter.post("/verify", async (req: Request, res: Response) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, correlationId = "bazaar_verify" } = req.body;

    const isValid = verifyRazorpaySignatureServer({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isValid) {
      return res.status(400).json({ success: false, error: "SIGNATURE_VERIFICATION_FAILED" });
    }

    const transaction = await db.transaction.findFirst({
      where: { razorpayOrderId: razorpay_order_id },
    });

    if (transaction) {
      await db.transaction.update({
        where: { id: transaction.id },
        data: { status: "SUCCESS", razorpayPaymentId: razorpay_payment_id },
      });
      await db.purchaseApproval.update({
        where: { id: transaction.purchaseApprovalId },
        data: { status: "APPROVED", approvedAt: new Date() },
      });
    }

    await recordAuditEvent({
      correlationId,
      eventType: "PAYMENT_CAPTURED",
      outcome: "SUCCESS",
      metadata: { orderId: razorpay_order_id, paymentId: razorpay_payment_id },
    });

    return res.json({ success: true, message: "Payment verified successfully" });
  } catch (error: any) {
    console.error("Payment Verify Error:", error);
    return res.status(500).json({ error: "INTERNAL_ERROR", message: error.message });
  }
});
