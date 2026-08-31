import { Router, Request, Response } from "express";

export const bridgeRouter = Router();

// Store Configuration Interface
export interface StoreBridgeConfig {
  storeId: string;
  storeName: string;
  baseUrl: string;
  authStrategy: "AUTO_LOGIN_JWT" | "STATIC_BEARER" | "API_KEY_HEADER" | "NONE";
  authConfig: {
    loginEndpoint: string;
    email: string;
    password: string;
    tokenJsonPath: string; // e.g. "data.token"
    staticToken?: string;
    apiKeyHeader?: string;
    apiKeyValue?: string;
  };
  endpointMappings: {
    products: string; // default: "/products"
    cart: string;     // default: "/cart"
    checkout: string; // default: "/orders"
    orders: string;   // default: "/orders"
  };
  lastTestedAt?: string;
  lastTestStatus?: "SUCCESS" | "FAILED" | "UNTESTED";
}

// In-Memory Active Configuration (Defaults initialized from environment)
let activeConfig: StoreBridgeConfig = {
  storeId: "demoshop-default",
  storeName: "DemoShop Store",
  baseUrl: process.env.DEMOSHOP_API_URL || "https://demo-shop-api.onrender.com/api",
  authStrategy: "AUTO_LOGIN_JWT",
  authConfig: {
    loginEndpoint: "/auth/login",
    email: process.env.DEMOSHOP_USER || "customer@demo.com",
    password: process.env.DEMOSHOP_PASSWORD || "Customer@123",
    tokenJsonPath: "data.token",
    staticToken: "",
    apiKeyHeader: "X-API-Key",
    apiKeyValue: "",
  },
  endpointMappings: {
    products: "/products",
    cart: "/cart",
    checkout: "/orders",
    orders: "/orders",
  },
  lastTestedAt: undefined,
  lastTestStatus: "UNTESTED",
};

let cachedJwtToken: string | null = null;

// Helper: Extract nested property via path like "data.token"
function getNestedValue(obj: any, path: string): string | null {
  if (!obj) return null;
  const parts = path.split(".");
  let curr = obj;
  for (const part of parts) {
    if (curr && typeof curr === "object" && part in curr) {
      curr = curr[part];
    } else {
      return null;
    }
  }
  return typeof curr === "string" ? curr : null;
}

// Helper: Resolve Authentication Headers
async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const config = activeConfig;

  if (config.authStrategy === "NONE") {
    return {};
  }

  if (config.authStrategy === "STATIC_BEARER") {
    return {
      Authorization: `Bearer ${config.authConfig.staticToken || ""}`,
    };
  }

  if (config.authStrategy === "API_KEY_HEADER") {
    const headerName = config.authConfig.apiKeyHeader || "X-API-Key";
    return {
      [headerName]: config.authConfig.apiKeyValue || "",
    };
  }

  // AUTO_LOGIN_JWT
  if (!cachedJwtToken || forceRefresh) {
    const loginUrl = `${config.baseUrl.replace(/\/$/, "")}${config.authConfig.loginEndpoint}`;
    const res = await fetch(loginUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: config.authConfig.email,
        password: config.authConfig.password,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Auto-login failed with status ${res.status}: ${errText}`);
    }

    const data = await res.json();
    const token = getNestedValue(data, config.authConfig.tokenJsonPath || "data.token");
    if (!token) {
      throw new Error(`Could not find token at path "${config.authConfig.tokenJsonPath}" in login response.`);
    }

    cachedJwtToken = token;
  }

  return {
    Authorization: `Bearer ${cachedJwtToken}`,
  };
}

// Helper: Generic Forwarder with auto 401 retry
async function forwardRequest(
  endpointPath: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  body?: any,
  queryParams?: Record<string, any>,
  requireAuth = true
): Promise<{ status: number; data: any; headers: any }> {
  const config = activeConfig;
  let url = `${config.baseUrl.replace(/\/$/, "")}${endpointPath}`;

  if (queryParams && Object.keys(queryParams).length > 0) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(queryParams)) {
      if (v !== undefined && v !== null && v !== "") {
        params.append(k, String(v));
      }
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  let authHeaders: Record<string, string> = {};
  if (requireAuth) {
    authHeaders = await getAuthHeaders(false);
  }

  let res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  // Handle 401 Token Expiry by attempting one refresh
  if (res.status === 401 && requireAuth && config.authStrategy === "AUTO_LOGIN_JWT") {
    authHeaders = await getAuthHeaders(true);
    res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  const contentType = res.headers.get("content-type") || "";
  let resData: any = null;
  if (contentType.includes("application/json")) {
    resData = await res.json();
  } else {
    resData = await res.text();
  }

  return {
    status: res.status,
    data: resData,
    headers: Object.fromEntries(res.headers.entries()),
  };
}

// ==========================================
// 1. CHATGPT / CUSTOM GPT ACTION ENDPOINTS
// ==========================================

// GET /products
bridgeRouter.get("/products", async (req: Request, res: Response) => {
  try {
    const result = await forwardRequest(
      activeConfig.endpointMappings.products || "/products",
      "GET",
      undefined,
      req.query as Record<string, any>,
      false
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json(data);
  } catch (error: any) {
    console.error("[BRIDGE PRODUCTS ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// GET /cart
bridgeRouter.get("/cart", async (_req: Request, res: Response) => {
  try {
    const result = await forwardRequest(
      activeConfig.endpointMappings.cart || "/cart",
      "GET",
      undefined,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json(data);
  } catch (error: any) {
    console.error("[BRIDGE GET CART ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// POST /cart
bridgeRouter.post("/cart", async (req: Request, res: Response) => {
  try {
    const result = await forwardRequest(
      activeConfig.endpointMappings.cart || "/cart",
      "POST",
      req.body,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json(data);
  } catch (error: any) {
    console.error("[BRIDGE POST CART ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// POST /checkout
bridgeRouter.post("/checkout", async (req: Request, res: Response) => {
  try {
    const result = await forwardRequest(
      activeConfig.endpointMappings.checkout || "/orders",
      "POST",
      req.body,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json(data);
  } catch (error: any) {
    console.error("[BRIDGE CHECKOUT ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// GET /orders
bridgeRouter.get("/orders", async (_req: Request, res: Response) => {
  try {
    const result = await forwardRequest(
      activeConfig.endpointMappings.orders || "/orders",
      "GET",
      undefined,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json(data);
  } catch (error: any) {
    console.error("[BRIDGE ORDERS ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// GET /openapi.json - Dynamic OpenAPI Schema for ChatGPT
bridgeRouter.get("/openapi.json", (req: Request, res: Response) => {
  const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
  const host = req.headers["x-forwarded-host"] || req.get("host") || "localhost:8000";
  const serverUrl = `${protocol}://${host}/bazaar`;

  const spec = {
    openapi: "3.0.0",
    info: {
      title: "Bazaar AI Shopping Assistant",
      version: "1.0.0",
      description: `Universal AI Shopping Bridge for ${activeConfig.storeName || "DemoShop"}. Connects AI Agents to live merchant catalogs and checkouts.`,
    },
    servers: [
      {
        url: serverUrl,
        description: "Active Cloud Bridge Server",
      },
    ],
    paths: {
      "/products": {
        get: {
          operationId: "listProducts",
          summary: "Search catalog products",
          parameters: [
            {
              name: "search",
              in: "query",
              description: "Product keyword or name to search (e.g. shirt, shoes, watch)",
              required: false,
              schema: { type: "string" },
            },
            {
              name: "category",
              in: "query",
              description: "Filter by category (e.g. Clothing, Electronics, Books, Accessories)",
              required: false,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": {
              description: "List of matching products with price, description, and stock",
            },
          },
        },
      },
      "/cart": {
        get: {
          operationId: "viewCart",
          summary: "View current shopping cart",
          responses: {
            "200": {
              description: "Current cart items, total amount, and item count",
            },
          },
        },
        post: {
          operationId: "addToCart",
          summary: "Add product to shopping cart",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["productId"],
                  properties: {
                    productId: {
                      type: "string",
                      description: "The unique ID of the product to add",
                    },
                    quantity: {
                      type: "integer",
                      default: 1,
                      description: "Number of items to add",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Item successfully added to cart",
            },
          },
        },
      },
      "/checkout": {
        post: {
          operationId: "checkoutOrder",
          summary: "Place order and checkout current cart",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["address"],
                  properties: {
                    address: {
                      type: "object",
                      required: ["name", "street", "city", "country", "zip"],
                      properties: {
                        name: { type: "string", description: "Recipient full name" },
                        street: { type: "string", description: "Street address" },
                        city: { type: "string", description: "City" },
                        country: { type: "string", description: "Country (e.g. USA, India)" },
                        zip: { type: "string", description: "Postal or ZIP code" },
                      },
                    },
                    paymentMethod: {
                      type: "string",
                      enum: ["card", "cash"],
                      default: "card",
                      description: "Payment method to use",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Order placed successfully with order ID and summary",
            },
          },
        },
      },
      "/orders": {
        get: {
          operationId: "getOrderHistory",
          summary: "Fetch customer order history and tracking status",
          responses: {
            "200": {
              description: "List of past orders and fulfillment statuses",
            },
          },
        },
      },
    },
  };

  return res.json(spec);
});

// ==========================================
// 2. DASHBOARD MANAGEMENT & DIAGNOSTICS APIs
// ==========================================

// GET /config
bridgeRouter.get("/config", (_req: Request, res: Response) => {
  // Return config with password / tokens masked for safety
  const safeConfig = {
    ...activeConfig,
    authConfig: {
      ...activeConfig.authConfig,
      password: activeConfig.authConfig.password ? "••••••••" : "",
      staticToken: activeConfig.authConfig.staticToken ? "••••••••" : "",
      apiKeyValue: activeConfig.authConfig.apiKeyValue ? "••••••••" : "",
    },
    hasCachedToken: !!cachedJwtToken,
  };
  return res.json({ config: safeConfig });
});

// POST /config
bridgeRouter.post("/config", (req: Request, res: Response) => {
  try {
    const { storeName, baseUrl, authStrategy, authConfig, endpointMappings } = req.body;

    if (baseUrl) activeConfig.baseUrl = baseUrl.trim();
    if (storeName) activeConfig.storeName = storeName.trim();
    if (authStrategy) activeConfig.authStrategy = authStrategy;

    if (authConfig) {
      if (authConfig.loginEndpoint !== undefined) activeConfig.authConfig.loginEndpoint = authConfig.loginEndpoint;
      if (authConfig.email !== undefined) activeConfig.authConfig.email = authConfig.email;
      // Only overwrite password if a real non-masked value was submitted
      if (authConfig.password && authConfig.password !== "••••••••") {
        activeConfig.authConfig.password = authConfig.password;
      }
      if (authConfig.tokenJsonPath !== undefined) activeConfig.authConfig.tokenJsonPath = authConfig.tokenJsonPath;
      if (authConfig.staticToken && authConfig.staticToken !== "••••••••") {
        activeConfig.authConfig.staticToken = authConfig.staticToken;
      }
      if (authConfig.apiKeyHeader !== undefined) activeConfig.authConfig.apiKeyHeader = authConfig.apiKeyHeader;
      if (authConfig.apiKeyValue && authConfig.apiKeyValue !== "••••••••") {
        activeConfig.authConfig.apiKeyValue = authConfig.apiKeyValue;
      }
    }

    if (endpointMappings) {
      activeConfig.endpointMappings = {
        ...activeConfig.endpointMappings,
        ...endpointMappings,
      };
    }

    // Invalidate cached token on config change
    cachedJwtToken = null;
    activeConfig.lastTestStatus = "UNTESTED";

    return res.json({ success: true, message: "Bridge configuration updated.", config: activeConfig });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /test-auth
bridgeRouter.post("/test-auth", async (req: Request, res: Response) => {
  const startTime = Date.now();
  try {
    // Optionally test against credentials provided in the test payload
    const testEmail = req.body.email || activeConfig.authConfig.email;
    const testPassword = (req.body.password && req.body.password !== "••••••••") 
      ? req.body.password 
      : activeConfig.authConfig.password;
    const testBaseUrl = req.body.baseUrl || activeConfig.baseUrl;
    const testLoginEndpoint = req.body.loginEndpoint || activeConfig.authConfig.loginEndpoint;
    const testTokenPath = req.body.tokenJsonPath || activeConfig.authConfig.tokenJsonPath;

    const loginUrl = `${testBaseUrl.replace(/\/$/, "")}${testLoginEndpoint}`;
    const response = await fetch(loginUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
      }),
    });

    const latencyMs = Date.now() - startTime;
    const resData = await response.json().catch(() => null);

    if (!response.ok) {
      activeConfig.lastTestedAt = new Date().toISOString();
      activeConfig.lastTestStatus = "FAILED";
      return res.status(response.status).json({
        success: false,
        latencyMs,
        status: response.status,
        message: resData?.error || `Authentication failed with status ${response.status}`,
        details: resData,
      });
    }

    const token = getNestedValue(resData, testTokenPath);
    if (!token) {
      activeConfig.lastTestedAt = new Date().toISOString();
      activeConfig.lastTestStatus = "FAILED";
      return res.status(422).json({
        success: false,
        latencyMs,
        message: `Response received, but token was not found at JSON path "${testTokenPath}"`,
        rawResponse: resData,
      });
    }

    // Save cached token
    cachedJwtToken = token;
    activeConfig.lastTestedAt = new Date().toISOString();
    activeConfig.lastTestStatus = "SUCCESS";

    return res.json({
      success: true,
      latencyMs,
      tokenPreview: `${token.substring(0, 16)}...${token.substring(token.length - 8)}`,
      user: resData?.data?.user || { email: testEmail },
      message: "Authentication successful. JWT Bearer token cached for GPT Actions.",
    });
  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    activeConfig.lastTestedAt = new Date().toISOString();
    activeConfig.lastTestStatus = "FAILED";
    return res.status(500).json({
      success: false,
      latencyMs,
      message: error.message || "Failed to reach target merchant endpoint",
    });
  }
});

// POST /test-action
bridgeRouter.post("/test-action", async (req: Request, res: Response) => {
  const startTime = Date.now();
  try {
    const { action, params, payload } = req.body;
    let endpoint = "/products";
    let method: "GET" | "POST" = "GET";
    let reqBody = payload;
    let query = params;
    let requireAuth = true;

    switch (action) {
      case "products":
        endpoint = activeConfig.endpointMappings.products || "/products";
        method = "GET";
        requireAuth = false;
        break;
      case "cart":
        endpoint = activeConfig.endpointMappings.cart || "/cart";
        method = "GET";
        break;
      case "addToCart":
        endpoint = activeConfig.endpointMappings.cart || "/cart";
        method = "POST";
        break;
      case "checkout":
        endpoint = activeConfig.endpointMappings.checkout || "/orders";
        method = "POST";
        break;
      case "orders":
        endpoint = activeConfig.endpointMappings.orders || "/orders";
        method = "GET";
        break;
      default:
        return res.status(400).json({ error: `Unknown test action: ${action}` });
    }

    const fullUrl = `${activeConfig.baseUrl.replace(/\/$/, "")}${endpoint}`;
    const result = await forwardRequest(endpoint, method, reqBody, query, requireAuth);
    const latencyMs = Date.now() - startTime;

    return res.json({
      success: result.status >= 200 && result.status < 300,
      action,
      method,
      endpoint: fullUrl,
      status: result.status,
      latencyMs,
      data: result.data,
    });
  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    return res.status(500).json({
      success: false,
      latencyMs,
      error: error.message,
    });
  }
});
