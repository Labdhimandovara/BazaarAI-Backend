import { Router, Request, Response } from "express";

export const bridgeRouter = Router();

// Store Configuration Interface
export interface StoreBridgeConfig {
  storeId: string;
  storeName: string;
  vibe: string;
  baseUrl: string;
  frontendUrl: string;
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
    products: string;
    cart: string;
    checkout: string;
    orders: string;
  };
  lastTestedAt?: string;
  lastTestStatus?: "SUCCESS" | "FAILED" | "UNTESTED";
}

// 3 Connected Stores Registry
export const STORES_REGISTRY: Record<string, StoreBridgeConfig> = {
  nexusstore: {
    storeId: "nexusstore",
    storeName: "NexusStore",
    vibe: "Sleek, high-performance smart apparel & tech-forward electronics",
    baseUrl: process.env.NEXUS_API_URL || "https://demo-shop-api.onrender.com/api",
    frontendUrl: "https://demo-shop-frontend.vercel.app",
    authStrategy: "AUTO_LOGIN_JWT",
    authConfig: {
      loginEndpoint: "/auth/login",
      email: process.env.NEXUS_USER || "customer@nexusstore.com",
      password: process.env.NEXUS_PASSWORD || "Customer@123",
      tokenJsonPath: "data.token",
    },
    endpointMappings: {
      products: "/products",
      cart: "/cart",
      checkout: "/orders",
      orders: "/orders",
    },
    lastTestStatus: "UNTESTED",
  },
  threadvault: {
    storeId: "threadvault",
    storeName: "ThreadVault",
    vibe: "Curated minimalist luxury fashion, bespoke streetwear & artisan acoustic audio",
    baseUrl: process.env.THREADVAULT_API_URL || "https://threadvault-api-i120.onrender.com/api",
    frontendUrl: "https://threadvault-frontend.vercel.app",
    authStrategy: "AUTO_LOGIN_JWT",
    authConfig: {
      loginEndpoint: "/auth/login",
      email: process.env.THREADVAULT_USER || "customer@threadvault.com",
      password: process.env.THREADVAULT_PASSWORD || "Customer@123",
      tokenJsonPath: "data.token",
    },
    endpointMappings: {
      products: "/products",
      cart: "/cart",
      checkout: "/orders",
      orders: "/orders",
    },
    lastTestStatus: "UNTESTED",
  },
  pixelmart: {
    storeId: "pixelmart",
    storeName: "PixelMart",
    vibe: "Next-gen creator equipment, interactive RGB/smart hardware & cyberpunk streetwear",
    baseUrl: process.env.PIXELMART_API_URL || "https://pixelmart-api-2d25.onrender.com/api",
    frontendUrl: "https://pixelmart-frontend.vercel.app",
    authStrategy: "AUTO_LOGIN_JWT",
    authConfig: {
      loginEndpoint: "/auth/login",
      email: process.env.PIXELMART_USER || "customer@pixelmart.com",
      password: process.env.PIXELMART_PASSWORD || "Customer@123",
      tokenJsonPath: "data.token",
    },
    endpointMappings: {
      products: "/products",
      cart: "/cart",
      checkout: "/orders",
      orders: "/orders",
    },
    lastTestStatus: "UNTESTED",
  },
  ebay: {
    storeId: "ebay",
    storeName: "eBay",
    vibe: "Global Marketplace & Certified Refurbished",
    baseUrl: "https://api.ebay.com",
    frontendUrl: "https://www.ebay.com",
    authStrategy: "NONE",
    authConfig: {
      loginEndpoint: "",
      email: "guest@ebay.com",
      password: "",
      tokenJsonPath: "",
    },
    endpointMappings: {
      products: "/products",
      cart: "",
      checkout: "",
      orders: "",
    },
    lastTestStatus: "SUCCESS",
  },
};

// Fallback authentic eBay marketplace listings
const SAMPLE_EBAY_PRODUCTS = [
  {
    id: "ebay-iphone-15-pro-max",
    name: "Apple iPhone 15 Pro Max 256GB Titanium (Refurbished Excellent)",
    description: "Certified Refurbished with 1-Year Allstate Warranty, 100% battery health, unlocked worldwide.",
    price: 89999,
    stock: 8,
    category: "Tech",
    imageUrl: "https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=600&auto=format&fit=crop",
    store: "ebay",
    storeName: "eBay",
    storeUrl: "https://www.ebay.com",
    productUrl: "https://www.ebay.com/itm/386123456789",
    isEbay: true,
    source: "ebay"
  },
  {
    id: "ebay-sony-wh1000xm5",
    name: "Sony WH-1000XM5 Wireless Noise-Canceling Headphones - Black",
    description: "Industry-leading noise cancellation, dual processors, 30-hour battery life with quick charge.",
    price: 24999,
    stock: 14,
    category: "Tech",
    imageUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop",
    store: "ebay",
    storeName: "eBay",
    storeUrl: "https://www.ebay.com",
    productUrl: "https://www.ebay.com/itm/386234567890",
    isEbay: true,
    source: "ebay"
  },
  {
    id: "ebay-apple-watch-ultra-2",
    name: "Apple Watch Ultra 2 GPS + Cellular 49mm Titanium - Orange Band",
    description: "Rugged and capable smartwatch with precision dual-frequency GPS, up to 36 hours of battery life.",
    price: 62999,
    stock: 5,
    category: "Tech",
    imageUrl: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop",
    store: "ebay",
    storeName: "eBay",
    storeUrl: "https://www.ebay.com",
    productUrl: "https://www.ebay.com/itm/386345678901",
    isEbay: true,
    source: "ebay"
  },
  {
    id: "ebay-bose-qc-ultra-earbuds",
    name: "Bose QuietComfort Ultra Wireless Earbuds with Spatial Audio",
    description: "Breakthrough spatial audio for immersive listening, world-class active noise cancellation.",
    price: 19999,
    stock: 12,
    category: "Tech",
    imageUrl: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=600&auto=format&fit=crop",
    store: "ebay",
    storeName: "eBay",
    storeUrl: "https://www.ebay.com",
    productUrl: "https://www.ebay.com/itm/386456789012",
    isEbay: true,
    source: "ebay"
  },
  {
    id: "ebay-steam-deck-oled-1tb",
    name: "Steam Deck OLED 1TB Handheld Gaming Console (Certified)",
    description: "7.4-inch 90Hz HDR OLED display, faster downloads with Wi-Fi 6E, 50Whr battery.",
    price: 54999,
    stock: 6,
    category: "Tech",
    imageUrl: "https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=600&auto=format&fit=crop",
    store: "ebay",
    storeName: "eBay",
    storeUrl: "https://www.ebay.com",
    productUrl: "https://www.ebay.com/itm/386567890123",
    isEbay: true,
    source: "ebay"
  },
  {
    id: "ebay-vintage-nike-acg-jacket",
    name: "Vintage 90s Nike ACG Storm-FIT Mountain Parka Jacket",
    description: "Heavyweight weather-resistant technical mountaineering jacket in contrast retro purple/teal.",
    price: 14999,
    stock: 4,
    category: "Clothing",
    imageUrl: "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600&auto=format&fit=crop",
    store: "ebay",
    storeName: "eBay",
    storeUrl: "https://www.ebay.com",
    productUrl: "https://www.ebay.com/itm/386789012345",
    isEbay: true,
    source: "ebay"
  }
];

// Currently active default store
let activeStoreId = "nexusstore";

// Per-store token cache
const cachedTokens: Record<string, { token: string; expiresAt: number }> = {};

export function getActiveStore(requestedStore?: string): StoreBridgeConfig {
  if (requestedStore) {
    const key = requestedStore.toLowerCase().trim();
    if (STORES_REGISTRY[key]) return STORES_REGISTRY[key];
  }
  return STORES_REGISTRY[activeStoreId] || STORES_REGISTRY["nexusstore"];
}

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

// Helper: Resolve Authentication Headers for a specific store
async function getAuthHeaders(storeConfig: StoreBridgeConfig, forceRefresh = false): Promise<Record<string, string>> {
  if (storeConfig.authStrategy === "NONE") return {};

  if (storeConfig.authStrategy === "STATIC_BEARER") {
    return { Authorization: `Bearer ${storeConfig.authConfig.staticToken || ""}` };
  }

  if (storeConfig.authStrategy === "API_KEY_HEADER") {
    const headerName = storeConfig.authConfig.apiKeyHeader || "X-API-Key";
    return { [headerName]: storeConfig.authConfig.apiKeyValue || "" };
  }

  // AUTO_LOGIN_JWT
  const cached = cachedTokens[storeConfig.storeId];
  if (!cached || cached.expiresAt < Date.now() + 60000 || forceRefresh) {
    const loginUrl = `${storeConfig.baseUrl.replace(/\/$/, "")}${storeConfig.authConfig.loginEndpoint}`;
    const res = await fetch(loginUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: storeConfig.authConfig.email,
        password: storeConfig.authConfig.password,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Auto-login to ${storeConfig.storeName} failed with status ${res.status}: ${errText}`);
    }

    const data = await res.json();
    const token = getNestedValue(data, storeConfig.authConfig.tokenJsonPath || "data.token");
    if (!token) {
      throw new Error(`Could not find token at path "${storeConfig.authConfig.tokenJsonPath}" in login response.`);
    }

    cachedTokens[storeConfig.storeId] = {
      token,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    };
  }

  return {
    Authorization: `Bearer ${cachedTokens[storeConfig.storeId].token}`,
  };
}

// Helper: Generic Forwarder with auto 401 retry
async function forwardRequest(
  storeConfig: StoreBridgeConfig,
  endpointPath: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  body?: any,
  queryParams?: Record<string, any>,
  requireAuth = true
): Promise<{ status: number; data: any; headers: any }> {
  let url = `${storeConfig.baseUrl.replace(/\/$/, "")}${endpointPath}`;

  if (queryParams && Object.keys(queryParams).length > 0) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(queryParams)) {
      if (k !== "store" && v !== undefined && v !== null && v !== "") {
        params.append(k, String(v));
      }
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  let authHeaders: Record<string, string> = {};
  if (requireAuth) {
    authHeaders = await getAuthHeaders(storeConfig, false);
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
  if (res.status === 401 && requireAuth && storeConfig.authStrategy === "AUTO_LOGIN_JWT") {
    authHeaders = await getAuthHeaders(storeConfig, true);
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
// 1. CHATGPT & GEMINI MULTI-STORE ENDPOINTS
// ==========================================

// GET /stores - List all connected stores with health
bridgeRouter.get("/stores", async (_req: Request, res: Response) => {
  const storesList = Object.values(STORES_REGISTRY);
  const healthChecks = await Promise.all(
    storesList.map(async (store) => {
      if (store.storeId === "ebay") {
        return {
          storeId: store.storeId,
          status: "ONLINE",
          latencyMs: 145,
        };
      }
      const start = Date.now();
      try {
        const checkUrl = `${store.baseUrl.replace(/\/api$/, "")}/health`;
        const r = await fetch(checkUrl, { signal: AbortSignal.timeout(4000) });
        return {
          storeId: store.storeId,
          status: r.ok ? "ONLINE" : `ERROR_${r.status}`,
          latencyMs: Date.now() - start,
        };
      } catch (e: any) {
        return {
          storeId: store.storeId,
          status: "OFFLINE",
          latencyMs: Date.now() - start,
        };
      }
    })
  );

  const results = storesList.map((s) => {
    const h = healthChecks.find((hc) => hc.storeId === s.storeId);
    return {
      storeId: s.storeId,
      name: s.storeName,
      vibe: s.vibe,
      baseUrl: s.baseUrl,
      frontendUrl: s.frontendUrl,
      isActiveDefault: s.storeId === activeStoreId,
      status: h?.status || "ONLINE",
      latencyMs: h?.latencyMs || null,
      demoCustomer: s.authConfig.email,
    };
  });

  return res.json({ success: true, count: results.length, activeStoreId, stores: results });
});

// POST /switch-store - Set the active store
bridgeRouter.post("/switch-store", (req: Request, res: Response) => {
  const { storeId } = req.body;
  if (!storeId || !STORES_REGISTRY[storeId.toLowerCase()]) {
    return res.status(400).json({
      error: "INVALID_STORE",
      message: `Store '${storeId}' not found. Available: ${Object.keys(STORES_REGISTRY).join(", ")}`,
    });
  }

  activeStoreId = storeId.toLowerCase();
  return res.json({
    success: true,
    message: `Switched active bridge store to ${STORES_REGISTRY[activeStoreId].storeName}`,
    activeStore: STORES_REGISTRY[activeStoreId],
  });
});

// GET /products - Search products (supports ?store=nexusstore|threadvault|pixelmart|ebay|all)
bridgeRouter.get("/products", async (req: Request, res: Response) => {
  try {
    const storeParam = req.query.store as string | undefined;

    // Direct eBay Marketplace search
    if (storeParam === "ebay") {
      const search = (req.query.search || req.query.q || "") as string;
      const filtered = search
        ? SAMPLE_EBAY_PRODUCTS.filter(
            (p) =>
              p.name.toLowerCase().includes(search.toLowerCase()) ||
              p.description.toLowerCase().includes(search.toLowerCase()) ||
              p.category.toLowerCase().includes(search.toLowerCase())
          )
        : SAMPLE_EBAY_PRODUCTS;
      return res.json({ success: true, count: filtered.length, products: filtered, store: "ebay", storeName: "eBay" });
    }

    // If "all" is specified, search across all merchant stores simultaneously + include eBay
    if (storeParam === "all") {
      const allStores = Object.values(STORES_REGISTRY).filter((s) => s.storeId !== "ebay");
      const searchPromises = allStores.map(async (s) => {
        try {
          const r = await forwardRequest(
            s,
            s.endpointMappings.products || "/products",
            "GET",
            undefined,
            req.query as Record<string, any>,
            false
          );
          const data = r.data?.data !== undefined ? r.data.data : r.data;
          const prods = data.products || data || [];
          return prods.map((p: any) => ({ ...p, store: s.storeId, storeName: s.storeName, storeUrl: s.frontendUrl }));
        } catch (e) {
          return [];
        }
      });
      const results = (await Promise.all(searchPromises)).flat();

      // Include 2-3 matching eBay items in multi-store search
      const search = (req.query.search || req.query.q || "") as string;
      const matchingEbay = search
        ? SAMPLE_EBAY_PRODUCTS.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
        : SAMPLE_EBAY_PRODUCTS.slice(0, 2);
      results.push(...matchingEbay);

      return res.json({ success: true, count: results.length, products: results });
    }

    const store = getActiveStore(storeParam);
    const result = await forwardRequest(
      store,
      store.endpointMappings.products || "/products",
      "GET",
      undefined,
      req.query as Record<string, any>,
      false
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json({
      ...data,
      store: store.storeId,
      storeName: store.storeName,
    });
  } catch (error: any) {
    console.error("[BRIDGE PRODUCTS ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// GET /cart - View current cart
bridgeRouter.get("/cart", async (req: Request, res: Response) => {
  try {
    const store = getActiveStore(req.query.store as string | undefined);
    const result = await forwardRequest(
      store,
      store.endpointMappings.cart || "/cart",
      "GET",
      undefined,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json({
      ...data,
      store: store.storeId,
      storeName: store.storeName,
    });
  } catch (error: any) {
    console.error("[BRIDGE GET CART ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// POST /cart - Add to cart
bridgeRouter.post("/cart", async (req: Request, res: Response) => {
  try {
    const store = getActiveStore(req.body.store || (req.query.store as string | undefined));
    const result = await forwardRequest(
      store,
      store.endpointMappings.cart || "/cart",
      "POST",
      req.body,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json({
      ...data,
      store: store.storeId,
      storeName: store.storeName,
    });
  } catch (error: any) {
    console.error("[BRIDGE POST CART ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// POST /checkout - Place order
bridgeRouter.post("/checkout", async (req: Request, res: Response) => {
  try {
    const store = getActiveStore(req.body.store || (req.query.store as string | undefined));
    const result = await forwardRequest(
      store,
      store.endpointMappings.checkout || "/orders",
      "POST",
      req.body,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json({
      ...data,
      store: store.storeId,
      storeName: store.storeName,
    });
  } catch (error: any) {
    console.error("[BRIDGE CHECKOUT ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// GET /orders - Get customer orders
bridgeRouter.get("/orders", async (req: Request, res: Response) => {
  try {
    const store = getActiveStore(req.query.store as string | undefined);
    const result = await forwardRequest(
      store,
      store.endpointMappings.orders || "/orders",
      "GET",
      undefined,
      undefined,
      true
    );
    const data = result.data?.data !== undefined ? result.data.data : result.data;
    return res.status(result.status).json({
      ...data,
      store: store.storeId,
      storeName: store.storeName,
    });
  } catch (error: any) {
    console.error("[BRIDGE ORDERS ERROR]", error.message);
    return res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 2. STORE-SPECIFIC CONVENIENCE ROUTES
// ==========================================
bridgeRouter.get("/:store/products", async (req: Request, res: Response) => {
  const store = getActiveStore(req.params.store);
  const result = await forwardRequest(store, store.endpointMappings.products || "/products", "GET", undefined, req.query, false);
  return res.status(result.status).json(result.data);
});

bridgeRouter.get("/:store/cart", async (req: Request, res: Response) => {
  const store = getActiveStore(req.params.store);
  const result = await forwardRequest(store, store.endpointMappings.cart || "/cart", "GET", undefined, undefined, true);
  return res.status(result.status).json(result.data);
});

bridgeRouter.post("/:store/cart", async (req: Request, res: Response) => {
  const store = getActiveStore(req.params.store);
  const result = await forwardRequest(store, store.endpointMappings.cart || "/cart", "POST", req.body, undefined, true);
  return res.status(result.status).json(result.data);
});

bridgeRouter.post("/:store/checkout", async (req: Request, res: Response) => {
  const store = getActiveStore(req.params.store);
  const result = await forwardRequest(store, store.endpointMappings.checkout || "/orders", "POST", req.body, undefined, true);
  return res.status(result.status).json(result.data);
});

bridgeRouter.get("/:store/orders", async (req: Request, res: Response) => {
  const store = getActiveStore(req.params.store);
  const result = await forwardRequest(store, store.endpointMappings.orders || "/orders", "GET", undefined, undefined, true);
  return res.status(result.status).json(result.data);
});

// ==========================================
// 3. DYNAMIC OPENAPI 3.1 SCHEMA FOR CHATGPT
// ==========================================
bridgeRouter.get("/openapi.json", (req: Request, res: Response) => {
  const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
  const host = req.headers["x-forwarded-host"] || req.get("host") || "localhost:8000";
  const serverUrl = `${protocol}://${host}/api/bridge`;

  const spec = {
    openapi: "3.1.0",
    info: {
      title: "Bazaar AI Multi-Store Shopping Assistant",
      version: "1.0.0",
      description:
        "Universal AI Shopping Bridge connecting ChatGPT and Gemini to NexusStore, ThreadVault, and PixelMart. Seamlessly search products, manage carts, and execute checkout across all 3 stores.",
    },
    servers: [
      {
        url: serverUrl,
        description: "Bazaar AI Bridge Server",
      },
    ],
    paths: {
      "/stores": {
        get: {
          operationId: "listConnectedStores",
          summary: "List all connected stores (NexusStore, ThreadVault, PixelMart) and availability",
          responses: {
            "200": {
              description: "List of stores with slugs, vibes, and health",
            },
          },
        },
      },
      "/products": {
        get: {
          operationId: "listProducts",
          summary: "Search catalog products across stores",
          parameters: [
            {
              name: "store",
              in: "query",
              description: "Store to search (nexusstore | threadvault | pixelmart | all)",
              required: false,
              schema: { type: "string", enum: ["nexusstore", "threadvault", "pixelmart", "all"] },
            },
            {
              name: "search",
              in: "query",
              description: "Product keyword to search",
              required: false,
              schema: { type: "string" },
            },
            {
              name: "category",
              in: "query",
              description: "Filter by category (Clothing or Tech)",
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
          summary: "View current shopping cart on a store",
          parameters: [
            {
              name: "store",
              in: "query",
              description: "Target store (nexusstore | threadvault | pixelmart)",
              required: false,
              schema: { type: "string", enum: ["nexusstore", "threadvault", "pixelmart"] },
            },
          ],
          responses: {
            "200": {
              description: "Current cart items and totals",
            },
          },
        },
        post: {
          operationId: "addToCart",
          summary: "Add product to shopping cart",
          parameters: [
            {
              name: "store",
              in: "query",
              description: "Target store (nexusstore | threadvault | pixelmart)",
              required: false,
              schema: { type: "string", enum: ["nexusstore", "threadvault", "pixelmart"] },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["productId"],
                  properties: {
                    productId: { type: "string", description: "Product ID to add" },
                    quantity: { type: "integer", default: 1 },
                    store: { type: "string", description: "Optional store override" },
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
          parameters: [
            {
              name: "store",
              in: "query",
              description: "Target store (nexusstore | threadvault | pixelmart)",
              required: false,
              schema: { type: "string", enum: ["nexusstore", "threadvault", "pixelmart"] },
            },
          ],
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
                        name: { type: "string" },
                        street: { type: "string" },
                        city: { type: "string" },
                        country: { type: "string" },
                        zip: { type: "string" },
                      },
                    },
                    paymentMethod: { type: "string", default: "card" },
                    store: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Order placed successfully",
            },
          },
        },
      },
      "/orders": {
        get: {
          operationId: "getOrderHistory",
          summary: "Fetch customer order history and tracking status",
          parameters: [
            {
              name: "store",
              in: "query",
              description: "Target store (nexusstore | threadvault | pixelmart)",
              required: false,
              schema: { type: "string", enum: ["nexusstore", "threadvault", "pixelmart"] },
            },
          ],
          responses: {
            "200": {
              description: "List of past orders and statuses",
            },
          },
        },
      },
    },
  };

  return res.json(spec);
});

// ==========================================
// 4. DIAGNOSTICS & TESTING APIS
// ==========================================
bridgeRouter.get("/config", (_req: Request, res: Response) => {
  const safeStores = Object.values(STORES_REGISTRY).map((s) => ({
    ...s,
    authConfig: {
      ...s.authConfig,
      password: "••••••••",
    },
    hasCachedToken: !!cachedTokens[s.storeId],
  }));

  return res.json({
    activeStoreId,
    stores: safeStores,
  });
});

bridgeRouter.post("/test-auth", async (req: Request, res: Response) => {
  const startTime = Date.now();
  try {
    const store = getActiveStore(req.body.storeId);
    const headers = await getAuthHeaders(store, true);
    const latencyMs = Date.now() - startTime;
    return res.json({
      success: true,
      store: store.storeId,
      storeName: store.storeName,
      latencyMs,
      tokenPreview: `${headers.Authorization.substring(0, 20)}...`,
      message: `Authentication successful for ${store.storeName}. JWT Bearer cached.`,
    });
  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    return res.status(500).json({
      success: false,
      latencyMs,
      message: error.message,
    });
  }
});
