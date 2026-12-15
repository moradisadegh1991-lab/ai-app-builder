import { ARVAN_VERIFIED_MODELS, arvanReference, isRetiredArvanAutoRoute } from "@/lib/ai/arvan-reference";
import { tomanToUsdt } from "./currency";

export type ModelPricingTier = "economy" | "balanced" | "flagship";

export interface PublicModelPriceRow {
  model: string;
  displayName: string;
  tier: ModelPricingTier;
  baseInputTomanPerMillion: number;
  baseOutputTomanPerMillion: number;
  inputTomanPerMillion: number;
  outputTomanPerMillion: number;
  inputUsdtPerMillion: number;
  outputUsdtPerMillion: number;
}

const DEFAULT_MARGIN_PERCENT = 25;

/** Platform margin percent applied on top of upstream AI gateway tariffs for pay-as-you-go billing. */
export function paygMarginPercent(): number {
  const raw = Number(process.env.PAYG_MARGIN_PERCENT);
  if (Number.isFinite(raw) && raw >= 0 && raw <= 200) return raw;
  return DEFAULT_MARGIN_PERCENT;
}

function classifyTier(modelId: string): ModelPricingTier {
  if (/flash/i.test(modelId)) return "economy";
  if (/kimi/i.test(modelId)) return "balanced";
  return "flagship";
}

/**
 * Returns the public pay-as-you-go per-model price catalog (per 1M input/output tokens)
 * derived from the verified Arvan gateway tariff snapshot plus the configured platform margin.
 */
export function listPublicModelPrices(usdToTomanRate: number | null | undefined): PublicModelPriceRow[] {
  const marginMultiplier = 1 + paygMarginPercent() / 100;
  const rows: PublicModelPriceRow[] = [];

  for (const [modelId, meta] of Object.entries(ARVAN_VERIFIED_MODELS)) {
    if (isRetiredArvanAutoRoute(modelId)) continue;
    const snap = arvanReference.models.find((m) => m.name === meta.priceName);
    if (!snap) continue;
    const baseIn = Math.round(snap.inputTomanPerMillion);
    const baseOut = Math.round(snap.outputTomanPerMillion);
    const inputTomanPerMillion = Math.round(baseIn * marginMultiplier);
    const outputTomanPerMillion = Math.round(baseOut * marginMultiplier);

    rows.push({
      model: modelId,
      displayName: snap.name,
      tier: classifyTier(modelId),
      baseInputTomanPerMillion: baseIn,
      baseOutputTomanPerMillion: baseOut,
      inputTomanPerMillion,
      outputTomanPerMillion,
      inputUsdtPerMillion: Number(tomanToUsdt(inputTomanPerMillion, usdToTomanRate).toFixed(3)),
      outputUsdtPerMillion: Number(tomanToUsdt(outputTomanPerMillion, usdToTomanRate).toFixed(3)),
    });
  }

  return rows.sort((a, b) => a.outputTomanPerMillion - b.outputTomanPerMillion);
}
