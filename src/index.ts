import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

import { chatRouter } from "./routes/chat";
import { paymentRouter } from "./routes/payment";
import { merchantRouter } from "./routes/merchant";
import { productsRouter } from "./routes/products";
import { auditRouter } from "./routes/audit";
import { logsRouter } from "./routes/logs";
import { bridgeRouter } from "./routes/bridge";

const app = express();
const PORT = process.env.PORT || 8000;

// CORS setup
app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json());

// Health Check
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "OK", timestamp: new Date().toISOString(), service: "Bazaar AI Server" });
});

// ChatGPT Direct Actions & OpenAPI Endpoint
app.use("/bazaar", bridgeRouter);

// Mount API Routes
app.use("/api/chat", chatRouter);
app.use("/api/payment", paymentRouter);
app.use("/api/merchant", merchantRouter);
app.use("/api/products", productsRouter);
app.use("/api/audit", auditRouter);
app.use("/api/logs", logsRouter);
app.use("/api/bridge", bridgeRouter);

// Global Error Handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[SERVER ERROR]", err);
  res.status(err.status || 500).json({
    error: err.name || "INTERNAL_SERVER_ERROR",
    message: err.message || "An unexpected server error occurred.",
  });
});

if (process.env.NODE_ENV !== "production" || !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`===========================================`);
    console.log(`🚀 Bazaar AI Backend Server running on port ${PORT}`);
    console.log(`🔗 API Base: http://localhost:${PORT}/api`);
    console.log(`===========================================`);
  });
}

export default app;
