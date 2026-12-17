import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCachedArvanCatalogSnapshot,
  isModelMissingFromCachedCatalog,
  resetArvanCatalogSyncCache,
  syncArvanCatalog,
} from "../src/lib/ai/arvan-catalog-sync";

describe("Arvan /v1/models catalog sync", () => {
  beforeEach(() => {
    resetArvanCatalogSyncCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetArvanCatalogSyncCache();
  });

  it("returns unconfigured and fails open when Arvan gateway is not configured", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "");
    const snap = await syncArvanCatalog();
    expect(snap.source).toBe("unconfigured");
    expect(isModelMissingFromCachedCatalog("Gemini-2.5-Flash")).toBe(false);
    expect(getCachedArvanCatalogSnapshot()).toBeNull();
  });

  it("syncs /v1/models, caches within TTL, and identifies missing tracked models", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-key");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ id: "Kimi-K2.6" }, { id: "Claude-Sonnet-4.6" }, { id: "GPT-5.4" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const t0 = 1_700_000_000_000;
    const live = await syncArvanCatalog({ now: t0 });
    expect(live.source).toBe("live");
    expect(live.totalGatewayModels).toBe(3);
    expect(live.availableModels).toContain("Kimi-K2.6");
    expect(live.missingModels).toContain("Gemini-2.5-Flash");
    expect(isModelMissingFromCachedCatalog("Kimi-K2.6", t0 + 1_000)).toBe(false);
    expect(isModelMissingFromCachedCatalog("Gemini-2.5-Flash", t0 + 1_000)).toBe(true);

    // Subsequent call within TTL uses cache without hitting network.
    const cached = await syncArvanCatalog({ now: t0 + 60_000 });
    expect(cached.source).toBe("cache");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Force refresh hits network again.
    await syncArvanCatalog({ forceRefresh: true, now: t0 + 61_000 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("fails open on HTTP/network errors without throwing", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-key");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    const snap = await syncArvanCatalog();
    expect(snap.source).toBe("error");
    expect(snap.error).toContain("network down");
    expect(isModelMissingFromCachedCatalog("Gemini-2.5-Flash")).toBe(false);
  });
});
