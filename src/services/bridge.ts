export interface StoreConfig {
  slug: string;
  name: string;
  vibe: string;
  baseUrl: string;
  frontendUrl: string;
  demoCustomer: {
    email: string;
    password: string;
  };
}

export const CONNECTED_STORES: Record<string, StoreConfig> = {
  nexusstore: {
    slug: "nexusstore",
    name: "NexusStore",
    vibe: "Sleek, high-performance smart apparel & tech-forward electronics",
    baseUrl: process.env.NEXUS_API_URL || "https://demo-shop-api.onrender.com",
    frontendUrl: "https://demo-shop-frontend.vercel.app",
    demoCustomer: {
      email: "customer@nexusstore.com",
      password: "Customer@123",
    },
  },
  threadvault: {
    slug: "threadvault",
    name: "ThreadVault",
    vibe: "Curated minimalist luxury fashion, bespoke streetwear & artisan acoustic audio",
    baseUrl: process.env.THREADVAULT_API_URL || "https://threadvault-api-i120.onrender.com",
    frontendUrl: "https://threadvault-frontend.vercel.app",
    demoCustomer: {
      email: "customer@threadvault.com",
      password: "Customer@123",
    },
  },
  pixelmart: {
    slug: "pixelmart",
    name: "PixelMart",
    vibe: "Next-gen creator equipment, interactive RGB/smart hardware & cyberpunk streetwear",
    baseUrl: process.env.PIXELMART_API_URL || "https://pixelmart-api-2d25.onrender.com",
    frontendUrl: "https://pixelmart-frontend.vercel.app",
    demoCustomer: {
      email: "customer@pixelmart.com",
      password: "Customer@123",
    },
  },
};

export class StoreBridgeService {
  private tokenCache: Record<string, { token: string; expiresAt: number }> = {};

  getStore(storeSlug: string): StoreConfig {
    const key = storeSlug.toLowerCase().trim();
    const store = CONNECTED_STORES[key];
    if (!store) {
      throw new Error(`Store '${storeSlug}' not recognized. Available: ${Object.keys(CONNECTED_STORES).join(", ")}`);
    }
    return store;
  }

  getAllStores(): StoreConfig[] {
    return Object.values(CONNECTED_STORES);
  }

  async getCustomerToken(storeSlug: string): Promise<string> {
    const store = this.getStore(storeSlug);
    const cached = this.tokenCache[store.slug];
    if (cached && cached.expiresAt > Date.now() + 60000) {
      return cached.token;
    }

    const res = await fetch(`${store.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(store.demoCustomer),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(`Failed to authenticate with store ${store.name}: ${err.error || res.statusText}`);
    }

    const json: any = await res.json();
    const token = json.data?.token || json.token;
    if (!token) throw new Error(`Authentication succeeded but no token returned from ${store.name}`);

    this.tokenCache[store.slug] = {
      token,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    };

    return token;
  }

  async checkHealth(storeSlug: string): Promise<{ store: string; status: string; url: string; latencyMs: number }> {
    const store = this.getStore(storeSlug);
    const start = Date.now();
    try {
      const res = await fetch(`${store.baseUrl}/health`, { signal: AbortSignal.timeout(5000) });
      const latencyMs = Date.now() - start;
      return {
        store: store.slug,
        status: res.ok ? "ONLINE" : `ERROR_${res.status}`,
        url: store.baseUrl,
        latencyMs,
      };
    } catch (err: any) {
      return {
        store: store.slug,
        status: "OFFLINE",
        url: store.baseUrl,
        latencyMs: Date.now() - start,
      };
    }
  }

  async searchProducts(storeSlug: string, query?: string, category?: string, limit = 20) {
    const store = this.getStore(storeSlug);
    const params = new URLSearchParams();
    if (query) params.append("search", query);
    if (category && category !== "All") params.append("category", category);
    if (limit) params.append("limit", String(limit));

    const res = await fetch(`${store.baseUrl}/api/products?${params.toString()}`, {
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`Store ${store.name} returned HTTP ${res.status}`);
    }

    const json: any = await res.json();
    const products = json.data?.products || json.products || [];
    return products.map((p: any) => ({
      ...p,
      store: store.slug,
      storeName: store.name,
      storeUrl: store.frontendUrl,
      sourceUrl: `${store.baseUrl}/api/products/${p.id}`,
    }));
  }

  async searchAllStores(query?: string, category?: string) {
    const stores = this.getAllStores();
    const promises = stores.map(async (store) => {
      try {
        return await this.searchProducts(store.slug, query, category);
      } catch (err: any) {
        console.error(`[StoreBridge] Failed to fetch products from ${store.name}:`, err.message);
        return [];
      }
    });

    const results = await Promise.all(promises);
    return results.flat();
  }

  async getProduct(storeSlug: string, productId: string) {
    const store = this.getStore(storeSlug);
    const res = await fetch(`${store.baseUrl}/api/products/${productId}`, {
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      if (res.status === 404) return null;
      throw new Error(`Store ${store.name} returned HTTP ${res.status}`);
    }

    const json: any = await res.json();
    const product = json.data?.product || json.product || json.data;
    if (!product) return null;

    return {
      ...product,
      store: store.slug,
      storeName: store.name,
      storeUrl: store.frontendUrl,
    };
  }

  async getCart(storeSlug: string, userToken?: string) {
    const store = this.getStore(storeSlug);
    const token = userToken || (await this.getCustomerToken(storeSlug));

    const res = await fetch(`${store.baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) throw new Error(`Failed to fetch cart from ${store.name}`);
    const json: any = await res.json();
    return json.data || json;
  }

  async addToCart(storeSlug: string, productId: string, quantity = 1, userToken?: string) {
    const store = this.getStore(storeSlug);
    const token = userToken || (await this.getCustomerToken(storeSlug));

    const res = await fetch(`${store.baseUrl}/api/cart`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ productId, quantity }),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Failed to add item to ${store.name} cart`);
    }

    const json: any = await res.json();
    return json.data || json;
  }

  async createOrder(
    storeSlug: string,
    payload: {
      address: { name: string; street: string; city: string; country: string; zip: string };
      paymentMethod?: string;
    },
    userToken?: string
  ) {
    const store = this.getStore(storeSlug);
    const token = userToken || (await this.getCustomerToken(storeSlug));

    const res = await fetch(`${store.baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Failed to place order on ${store.name}`);
    }

    const json: any = await res.json();
    return json.data || json;
  }

  async getOrders(storeSlug: string, userToken?: string) {
    const store = this.getStore(storeSlug);
    const token = userToken || (await this.getCustomerToken(storeSlug));

    const res = await fetch(`${store.baseUrl}/api/orders`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) throw new Error(`Failed to fetch orders from ${store.name}`);
    const json: any = await res.json();
    return json.data || json;
  }
}

export const storeBridge = new StoreBridgeService();
