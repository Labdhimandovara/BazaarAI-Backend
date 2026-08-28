import { Router, Request, Response } from "express";
import { db } from "../lib/db";
import { recordAuditEvent } from "../services/audit";

export const logsRouter = Router();

function classifyLogLevel(eventType: string, outcome?: string | null): "ERROR" | "WARN" | "INFO" | "POLICY_BLOCK" {
  const normType = eventType.toUpperCase();
  const normOutcome = (outcome || "").toUpperCase();

  if (
    normType.includes("BLOCKED") ||
    normType.includes("POLICY_BLOCKED") ||
    normType.includes("PRICE_SPIKE") ||
    normOutcome === "BLOCKED"
  ) {
    return "POLICY_BLOCK";
  }

  if (
    normOutcome === "FAILURE" ||
    normOutcome === "FAILED" ||
    normOutcome === "ERROR" ||
    normType.includes("ERROR") ||
    normType.includes("FAILED") ||
    normType.includes("INVALIDATED")
  ) {
    return "ERROR";
  }

  if (
    normType.includes("EXPIRED") ||
    normType.includes("CLARIFICATION") ||
    normType.includes("UNAVAILABLE") ||
    normType.includes("WARN")
  ) {
    return "WARN";
  }

  return "INFO";
}

function generateHumanMessage(entry: {
  eventType: string;
  outcome?: string | null;
  amount?: number | null;
  currency?: string | null;
  metadata?: any;
}): string {
  const meta = entry.metadata || {};
  const inrStr = entry.amount ? `₹${(entry.amount / 100).toFixed(0)}` : "";

  switch (entry.eventType) {
    case "AI_INTENT_PARSED":
      if (entry.outcome === "FAILURE") {
        return `AI intent parser required user clarification: "${meta.clarificationQuestion || meta.message || "Unspecified"}"`;
      }
      return `Parsed shopping intent for "${meta.category || meta.query || "general"}" (Budget: ${meta.budget ? `₹${meta.budget / 100}` : "None"}, Objective: ${meta.objective || "best_value"})`;

    case "SEARCH_PERFORMED":
      return `Commerce search executed for query "${meta.query || "all"}" in category "${meta.category || "any"}"`;

    case "PRODUCTS_FOUND":
      return `Commerce search returned ${meta.resultCount ?? 0} offers from catalog`;

    case "PRODUCT_RECOMMENDED":
      return `Recommended winning product ${inrStr ? `(${inrStr})` : ""} with score ${meta.score ?? "N/A"}`;

    case "PURCHASE_POLICY_EVALUATED":
      if (entry.outcome === "BLOCKED") {
        return `Purchase policy BLOCKED transaction. Reasons: ${Array.isArray(meta.reasons) ? meta.reasons.join("; ") : "Policy limits exceeded"}`;
      }
      return `Purchase policy PASSED ${meta.itemCount ? `for ${meta.itemCount} item(s)` : ""} ${inrStr ? `totaling ${inrStr}` : ""}`;

    case "PURCHASE_PREPARED":
      return `Purchase authorization token issued (15-min lock) ${inrStr ? `for ${inrStr}` : ""}`;

    case "RAZORPAY_CHECKOUT_BLOCKED":
      return `Razorpay checkout BLOCKED: ${meta.reason || "Policy violation or price spike detected"}`;

    case "RAZORPAY_ORDER_CREATED":
      return `Razorpay order created (${meta.orderId || "order_pending"}) for ${inrStr}`;

    case "PAYMENT_CAPTURED":
      return `Payment successfully captured! Payment ID: ${meta.paymentId || "confirmed"}`;

    case "PAYMENT_FAILED":
      return `Payment failed: ${meta.reason || meta.error || "Payment verification failed"}`;

    default:
      return `${entry.eventType} ${entry.outcome ? `[${entry.outcome}]` : ""}`;
  }
}

// GET /api/logs
logsRouter.get("/", async (req: Request, res: Response) => {
  try {
    const level = (req.query.level as string)?.toUpperCase() || "ALL";
    const sessionId = (req.query.sessionId as string) || (req.query.correlationId as string);
    const query = (req.query.search as string)?.toLowerCase();
    const limit = Math.min(parseInt((req.query.limit as string) || "100", 10), 300);

    const auditWhere: any = {};
    if (sessionId) auditWhere.sessionId = sessionId;

    const auditRecords = await db.auditTrail.findMany({
      where: auditWhere,
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const commerceWhere: any = {};
    if (sessionId) commerceWhere.sessionId = sessionId;

    const commerceRecords = await db.commerceEvent.findMany({
      where: commerceWhere,
      orderBy: { timestamp: "desc" },
      take: limit,
    });

    const combinedLogs: any[] = [];

    for (const item of auditRecords) {
      let meta: any = null;
      if (item.metadata) {
        try {
          meta = JSON.parse(item.metadata);
        } catch {
          meta = { raw: item.metadata };
        }
      }

      const calculatedLevel = classifyLogLevel(item.eventType, item.outcome);
      const message = generateHumanMessage({
        eventType: item.eventType,
        outcome: item.outcome,
        amount: meta?.amount,
        currency: meta?.currency,
        metadata: meta,
      });

      combinedLogs.push({
        id: `audit_${item.id}`,
        timestamp: item.createdAt.toISOString(),
        source: "AUDIT",
        level: calculatedLevel,
        eventType: item.eventType,
        sessionId: item.sessionId,
        outcome: item.outcome,
        message,
        metadata: meta,
        amount: meta?.amount,
        currency: meta?.currency,
      });
    }

    for (const item of commerceRecords) {
      let meta: any = null;
      if (item.metadata) {
        try {
          meta = JSON.parse(item.metadata);
        } catch {
          meta = { raw: item.metadata };
        }
      }

      const calculatedLevel = classifyLogLevel(item.eventType, null);
      const message = generateHumanMessage({
        eventType: item.eventType,
        amount: item.amount,
        metadata: meta,
      });

      combinedLogs.push({
        id: `comm_${item.id}`,
        timestamp: item.timestamp.toISOString(),
        source: "COMMERCE",
        level: calculatedLevel,
        eventType: item.eventType,
        sessionId: item.sessionId,
        message,
        metadata: meta,
        amount: item.amount,
      });
    }

    combinedLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    let filtered = combinedLogs;
    if (level !== "ALL") {
      if (level === "ERROR") {
        filtered = filtered.filter((l) => l.level === "ERROR" || l.level === "POLICY_BLOCK");
      } else {
        filtered = filtered.filter((l) => l.level === level);
      }
    }

    if (query) {
      filtered = filtered.filter(
        (l) =>
          l.eventType.toLowerCase().includes(query) ||
          l.message.toLowerCase().includes(query) ||
          (l.sessionId && l.sessionId.toLowerCase().includes(query))
      );
    }

    const cappedLogs = filtered.slice(0, limit);

    return res.json({
      logs: cappedLogs,
      summary: {
        total: combinedLogs.length,
        errors: combinedLogs.filter((l) => l.level === "ERROR").length,
        policyBlocks: combinedLogs.filter((l) => l.level === "POLICY_BLOCK").length,
        warnings: combinedLogs.filter((l) => l.level === "WARN").length,
        info: combinedLogs.filter((l) => l.level === "INFO").length,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});

// POST /api/logs
logsRouter.post("/", async (req: Request, res: Response) => {
  try {
    const { eventType, level = "INFO", sessionId, message, metadata, outcome } = req.body;
    if (!eventType) return res.status(400).json({ error: "MISSING_EVENT_TYPE" });

    const record = await recordAuditEvent({
      correlationId: sessionId || `client_${Math.random().toString(36).substring(2, 10)}`,
      eventType: eventType.toUpperCase(),
      outcome: outcome || (level === "ERROR" ? "FAILURE" : level === "POLICY_BLOCK" ? "BLOCKED" : "SUCCESS"),
      metadata: { level, message, ...metadata },
    });

    return res.json({ success: true, logId: record.id });
  } catch (err: any) {
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});

// DELETE /api/logs
logsRouter.delete("/", async (_req: Request, res: Response) => {
  try {
    await db.auditTrail.deleteMany({});
    await db.commerceEvent.deleteMany({});
    return res.json({ success: true, message: "Logs cleared successfully." });
  } catch (err: any) {
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});
