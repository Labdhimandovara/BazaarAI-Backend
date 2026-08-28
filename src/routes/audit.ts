import { Router, Request, Response } from "express";
import { getAuditTimeline } from "../services/audit";

export const auditRouter = Router();

// GET /api/audit/timeline
auditRouter.get("/timeline", async (req: Request, res: Response) => {
  try {
    const { approvalId, correlationId } = req.query;

    const timeline = await getAuditTimeline({
      approvalId: typeof approvalId === "string" ? approvalId : undefined,
      correlationId: typeof correlationId === "string" ? correlationId : undefined,
    });

    return res.json({ timeline });
  } catch (err: any) {
    return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
  }
});
