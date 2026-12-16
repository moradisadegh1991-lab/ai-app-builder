import snapshot from "./arvan-price-snapshot.json";
import { isPremiumAdaptiveModelsEnabled } from "./adaptive-routing";
import type { AgentRole } from "../agents/contracts";
import type { AppTemplate } from "../db/schema";
import type { AppSpec } from "../spec";

export const BUILD_QUALITY_PROFILES = ["economy", "balanced", "precise", "flagship"] as const;
export const BUILD_PROFILE_MODEL_REVISION = 2;
export type BuildQualityProfileId = (typeof BUILD_QUALITY_PROFILES)[number];

export type ComplexityLevel = "simple" | "standard" | "complex" | "critical";

export interface ComplexityAssessment {
  score: number; // 0..100
  level: ComplexityLevel;
  levelLabel: string;
  summary: string;
  reasons: string[];
  hasSensitiveLogic: boolean;
  recommendedProfile: BuildQualityProfileId;
}

export interface StageModelPlan {
  step: "requirements" | "architecture" | "frontend" | "backend-schema" | "backend-logic" | "backend";
  label: string;
  role: AgentRole;
  model: string;
  estimatedInputTokens: readonly [number, number];
  estimatedOutputTokens: readonly [number, number];
  maxOutputTokens: number;
  estimatedCostToman: readonly [number, number];
  conservativeReservationToman: number;
}

export type CalibrationSource = "baseline" | "blended" | "empirical";

export interface ProfileCalibrationInfo {
  source: CalibrationSource;
  sampleCount: number;
  empiricalFirstPassRate?: number;
  empiricalAvgCostToman?: number;
}

export interface HistoricalProfileStats {
  sampleCount: number;
  firstPassSuccessCount: number;
  succeededCount: number;
  avgCostToman: number | null;
  p25CostToman: number | null;
  p75CostToman: number | null;
  avgTotalTokens: number | null;
}

export interface BuildProfileOption {
  id: BuildQualityProfileId;
  title: string;
  subtitle: string;
  badge: string | null;
  recommended: boolean;
  /** Calibrated planning range (not a guaranteed score). */
  accuracyRange: readonly [number, number];
  qualityFitLabel: string;
  warning: string | null;
  estimatedInputTokens: readonly [number, number];
  estimatedOutputTokens: readonly [number, number];
  estimatedTotalTokens: readonly [number, number];
  /** Expected typical cost range (1x public reference tariff) in Toman. */
  estimatedCostToman: readonly [number, number];
  /** Conservative 2x safety reservation bound in Toman. */
  estimatedReservationToman: number;
  stageCount: number;
  roleModels: Record<"architect" | "frontend" | "backend" | "debugger", string>;
  stages: StageModelPlan[];
  calibration: ProfileCalibrationInfo;
}

export interface BuildAdvisorReport {
  kind: "spec" | "code";
  complexity: ComplexityAssessment;
  options: BuildProfileOption[];
  calibrationSummary: {
    source: CalibrationSource;
    totalSamples: number;
  };
  tariffUpdatedAt: string;
  disclaimer: string;
}

export interface BuildAdvisorInput {
  kind: "spec" | "code";
  idea?: string;
  spec?: AppSpec | null;
  textLength?: number;
  screens?: number;
  needsBackend?: boolean;
  attachments?: number;
  template?: AppTemplate;
}

export interface BuildAdvisorPolicyOptions {
  /** Mirrors AI_ADAPTIVE_MODEL_ROUTING=1 staged backend split (architecture + backend-schema + backend-logic). */
  stagedBackend?: boolean;
}

const SENSITIVE_LOGIC_RE =
  /رزرو|نوبت|هم[‌ -]?زمان|موجودی|محاسب|پرداخت|درگاه|سطح دسترسی|تراکنش|انبار|حسابداری|کیف پول|\b(?:bookings?|reservations?|concurren\w*|inventory|calculat\w*|payments?|permissions?|transactions?|wallet|accounting)\b/i;

const CAPACITY_ENROLL_RE = /ثبت[‌\s-]*نام|پذیرش|\b(?:enrol\w*|registration|sign[ -]?up|admission)\b/i;
const CAPACITY_LIMIT_RE = /ظرفیت|سهمیه|تعداد جا|صندلی|\b(?:capacity|seats?|spots?|quota)\b/i;

function hasCapacityConstraintText(text: string): boolean {
  return CAPACITY_ENROLL_RE.test(text) && CAPACITY_LIMIT_RE.test(text);
}

const PRICE_NAME_BY_MODEL: Record<string, string> = {
  "Gemini-2.5-Flash": "Gemini 2.5 Flash",
  "Gemini-3-Flash-Preview": "Gemini 3 Flash Preview",
  "Kimi-K2.6": "Kimi K2.6",
  "Gemini-2.5-Pro": "Gemini 2.5 Pro",
  "Gemini-3.1-Pro-Preview": "Gemini 3.1 Pro Preview",
  "Claude-Sonnet-4.6": "Claude Sonnet 4.6",
  "Claude-Opus-4.6": "Claude Opus 4.6",
  "GPT-5.4": "GPT-5.4",
};

function lookupModelRate(modelId: string): { inputTomanPerMillion: number; outputTomanPerMillion: number } {
  const priceName = PRICE_NAME_BY_MODEL[modelId] ?? modelId.replace(/-/g, " ");
  const entry = snapshot.models.find((m) => m.name === priceName);
  if (entry) {
    return {
      inputTomanPerMillion: entry.inputTomanPerMillion,
      outputTomanPerMillion: entry.outputTomanPerMillion,
    };
  }
  // Safe fallback to Gemini 2.5 Flash rate if catalog name is somehow missing
  return { inputTomanPerMillion: 96_000, outputTomanPerMillion: 800_000 };
}

function calcToman(modelId: string, inputTokens: number, outputTokens: number, margin = 1): number {
  const rate = lookupModelRate(modelId);
  return Math.max(
    1,
    Math.ceil(
      ((inputTokens * rate.inputTomanPerMillion + outputTokens * rate.outputTomanPerMillion) * margin) / 1_000_000,
    ),
  );
}

/**
 * Computes a transparent, deterministic complexity score (0..100) from the user's idea
 * or approved AppSpec with zero LLM calls.
 */
export function assessProjectComplexity(input: BuildAdvisorInput): ComplexityAssessment {
  const spec = input.spec ?? null;
  const needsBackend = Boolean(spec ? spec.needsBackend : input.needsBackend);
  const screens = Math.max(1, spec?.screens.length ?? input.screens ?? 1);
  const features = spec?.features ?? [];
  const entities = spec?.dataModel?.length ?? 0;
  const modules = spec?.businessModules?.length ?? 0;
  const attachments = Math.max(0, input.attachments ?? 0);
  const combinedText = [
    input.idea ?? "",
    spec?.appName ?? "",
    spec?.summary ?? "",
    ...features,
    ...(spec?.screens.map((s) => `${s.name} ${s.purpose}`) ?? []),
  ].join(" ");

  const hasSensitiveLogic = SENSITIVE_LOGIC_RE.test(combinedText) || hasCapacityConstraintText(combinedText);

  let score = 12;
  const reasons: string[] = [];

  if (needsBackend) {
    score += 28;
    reasons.push("دارای سرور اختصاصی (API) و پایگاه‌داده PostgreSQL");
  } else {
    reasons.push("رابط کاربری مستقل و آفلاین بدون نیاز به سرور");
  }

  if (hasSensitiveLogic) {
    score += 26;
    reasons.push("شامل منطق حساس یا رقابتی (ظرفیت، رزرو هم‌زمان، پرداخت یا محاسبات)");
  }

  if (screens >= 6) {
    score += 20;
    reasons.push(`${screens.toLocaleString("fa-IR")} صفحهٔ مجزا با ناوبری چندبخشی`);
  } else if (screens >= 4) {
    score += 15;
    reasons.push(`${screens.toLocaleString("fa-IR")} صفحهٔ کاربردی`);
  } else if (screens >= 2) {
    score += 8;
    reasons.push(`${screens.toLocaleString("fa-IR")} صفحهٔ اصلی`);
  }

  if (features.length >= 8) {
    score += 12;
    reasons.push(`${features.length.toLocaleString("fa-IR")} قابلیت و جریان کاربری`);
  } else if (features.length >= 4) {
    score += 6;
  }

  if (entities >= 4) {
    score += 12;
    reasons.push(`${entities.toLocaleString("fa-IR")} موجودیت داده و ارتباط بین جداول`);
  } else if (entities >= 2) {
    score += 6;
  }

  if (modules >= 3) {
    score += 12;
    reasons.push(`${modules.toLocaleString("fa-IR")} ماژول کسب‌وکار متصل`);
  } else if (modules >= 1) {
    score += 6;
    reasons.push(`${modules.toLocaleString("fa-IR")} ماژول کسب‌وکار`);
  }

  if (attachments >= 1) {
    score += 5;
    reasons.push(`${attachments.toLocaleString("fa-IR")} فایل پیوست مرجع`);
  }

  if (input.template === "expo") {
    score += 6;
    reasons.push("اپ بومی اندروید (React Native / Expo)");
  }

  score = Math.min(100, Math.max(5, score));

  let level: ComplexityLevel;
  let levelLabel: string;
  let summary: string;
  let recommendedProfile: BuildQualityProfileId;

  if (score <= 25) {
    level = "simple";
    levelLabel = "ساده";
    summary = "ساختار این پروژه سبک و سرراست است؛ مدل اقتصادی هم خروجی تمیز و سریعی می‌دهد.";
    recommendedProfile = "economy";
  } else if (score <= 54) {
    level = "standard";
    levelLabel = "متوسط";
    summary = "این پروژه چندین بخش و تعامل کاربری دارد؛ ترکیب هوشمند بهترین نسبت کیفیت به هزینه را می‌دهد.";
    recommendedProfile = "balanced";
  } else if (score <= 79) {
    level = "complex";
    levelLabel = "پیچیده";
    summary = "وجود بک‌اند، چند صفحه یا منطق حساس نیازمند مدل‌های استدلالی و کدنویس قوی‌تر است.";
    recommendedProfile = "precise";
  } else {
    level = "critical";
    levelLabel = "حساس و تراکنشی";
    summary = "پروژه شامل منطق تراکنشی یا چندبخشی سنگین است؛ مدل‌های قوی‌تر ریسک خطا در دور اول را به‌شدت کم می‌کنند.";
    recommendedProfile = "flagship";
  }

  return {
    score,
    level,
    levelLabel,
    summary,
    reasons: reasons.slice(0, 4),
    hasSensitiveLogic,
    recommendedProfile,
  };
}

export function profileRoleModels(
  profile: BuildQualityProfileId,
): Record<"architect" | "frontend" | "backend" | "debugger", string> {
  if (isPremiumAdaptiveModelsEnabled()) {
    switch (profile) {
      case "economy":
        return {
          architect: "Gemini-3-Flash-Preview",
          frontend: "Gemini-3-Flash-Preview",
          backend: "Gemini-3-Flash-Preview",
          debugger: "Gemini-3-Flash-Preview",
        };
      case "balanced":
        return {
          architect: "GPT-5.4",
          frontend: "Claude-Sonnet-4.6",
          backend: "GPT-5.4",
          debugger: "Claude-Sonnet-4.6",
        };
      case "precise":
        return {
          architect: "Claude-Sonnet-4.6",
          frontend: "Claude-Sonnet-4.6",
          backend: "Claude-Sonnet-4.6",
          debugger: "Claude-Sonnet-4.6",
        };
      case "flagship":
        return {
          architect: "Claude-Opus-4.6",
          frontend: "Claude-Sonnet-4.6",
          backend: "Claude-Opus-4.6",
          debugger: "Claude-Opus-4.6",
        };
    }
  }
  switch (profile) {
    case "economy":
      return {
        architect: "Gemini-2.5-Flash",
        frontend: "Gemini-2.5-Flash",
        backend: "Gemini-2.5-Flash",
        debugger: "Gemini-2.5-Flash",
      };
    case "balanced":
      return {
        architect: "Kimi-K2.6",
        frontend: "Gemini-2.5-Flash",
        backend: "Kimi-K2.6",
        debugger: "Gemini-2.5-Flash",
      };
    case "precise":
      return {
        architect: "Kimi-K2.6",
        frontend: "Gemini-2.5-Flash",
        backend: "Kimi-K2.6",
        debugger: "Kimi-K2.6",
      };
    case "flagship":
      return {
        architect: "Gemini-3.1-Pro-Preview",
        frontend: "Gemini-2.5-Flash",
        backend: "Gemini-3.1-Pro-Preview",
        debugger: "Gemini-3.1-Pro-Preview",
      };
  }
}

/**
 * Resolves the exact verified Arvan model for a role/step when a user chose a qualityProfile.
 * Runs authoritatively on the server so clients never pass arbitrary raw model IDs.
 */
export function resolveQualityProfileModel(
  profile: BuildQualityProfileId,
  role: AgentRole,
  step?: string,
): string {
  const models = profileRoleModels(profile);
  if (role === "architect" || role === "designer" || role === "reviewer") {
    return models.architect;
  }
  if (role === "frontend") return models.frontend;
  if (role === "debugger") return models.debugger;
  // The legacy precise profile reserves the stronger reasoning model for the smaller SQL stage.
  if (!isPremiumAdaptiveModelsEnabled() && profile === "precise" && step === "backend-schema") {
    return "Gemini-3.1-Pro-Preview";
  }
  return models.backend;
}

function qualityFitLabelFor(mid: number): string {
  if (mid >= 94) return "دقت حداکثری";
  if (mid >= 88) return "کیفیت خیلی بالا";
  if (mid >= 80) return "کیفیت خوب و متعادل";
  return "ریسک بالاتر خطا";
}

function qualityFitFor(
  profile: BuildQualityProfileId,
  complexity: ComplexityAssessment,
): { accuracyRange: readonly [number, number]; qualityFitLabel: string; warning: string | null } {
  const table: Record<ComplexityLevel, Record<BuildQualityProfileId, readonly [number, number]>> = {
    simple: {
      economy: [90, 96],
      balanced: [93, 97],
      precise: [94, 98],
      flagship: [95, 99],
    },
    standard: {
      economy: [78, 86],
      balanced: [88, 94],
      precise: [91, 96],
      flagship: [94, 98],
    },
    complex: {
      economy: [66, 76],
      balanced: [83, 90],
      precise: [90, 95],
      flagship: [93, 98],
    },
    critical: {
      economy: [58, 70],
      balanced: [80, 88],
      precise: [88, 94],
      flagship: [93, 98],
    },
  };

  const accuracyRange = table[complexity.level][profile];
  const mid = (accuracyRange[0] + accuracyRange[1]) / 2;
  const qualityFitLabel = qualityFitLabelFor(mid);

  let warning: string | null = null;
  if (profile === "economy" && (complexity.level === "complex" || complexity.level === "critical")) {
    warning = complexity.hasSensitiveLogic
      ? "برای منطق هم‌زمان و ظرفیت محدود، احتمال خطای منطقی یا نیاز به دور اصلاح بیشتر است."
      : "برای این سطح پیچیدگی، مدل اقتصادی ممکن است به اصلاح مجدد نیاز پیدا کند.";
  } else if (profile === "balanced" && complexity.level === "critical") {
    warning = "گزینهٔ اقتصادیِ قابل‌قبول؛ برای اطمینان بالاتر در تراکنش‌های حساس، سطح «دقیق» یا «حداکثر دقت» بهتر است.";
  } else if ((profile === "precise" || profile === "flagship") && complexity.level === "simple") {
    warning = "این پروژه ساده است؛ گزینهٔ «اقتصادی» با هزینهٔ کمتر معمولاً نتیجهٔ مشابهی می‌دهد.";
  }

  return { accuracyRange, qualityFitLabel, warning };
}

function buildStagePlans(
  input: BuildAdvisorInput,
  profile: BuildQualityProfileId,
  opts: BuildAdvisorPolicyOptions,
): StageModelPlan[] {
  const spec = input.spec ?? null;
  const needsBackend = Boolean(spec ? spec.needsBackend : input.needsBackend);
  const screens = Math.min(8, Math.max(1, spec?.screens.length ?? input.screens ?? 1));
  const features = spec?.features.length ?? 2;
  const attachments = Math.min(20, Math.max(0, input.attachments ?? 0));
  const textLen = Math.max(0, input.textLength ?? input.idea?.length ?? 200);
  const attachTokens = attachments * 1500;

  if (input.kind === "spec") {
    const model = resolveQualityProfileModel(profile, "architect", "requirements");
    const inMin = 1200 + Math.min(2000, Math.round(textLen / 2));
    const inMax = 2800 + Math.min(4500, textLen) + attachTokens;
    const outMin = 700;
    const outMax = 2200;
    const resInputBound = Math.max(inMax, 4500) + 4096;
    return [
      {
        step: "requirements",
        label: "تحلیل ایده و نقشهٔ محصول",
        role: "architect",
        model,
        estimatedInputTokens: [inMin, inMax],
        estimatedOutputTokens: [outMin, outMax],
        maxOutputTokens: 8000,
        estimatedCostToman: [calcToman(model, inMin, outMin), calcToman(model, inMax, outMax)],
        conservativeReservationToman: calcToman(model, resInputBound, 8000, 2),
      },
    ];
  }

  const stages: StageModelPlan[] = [];
  const splitFrontend = screens >= 3 || features >= 6 || (spec?.businessModules?.length ?? 0) >= 2;
  const feMaxOut = splitFrontend ? 16000 : 18000;

  if (needsBackend) {
    const archModel = resolveQualityProfileModel(profile, "architect", "architecture");
    const archIn: readonly [number, number] = [600 + screens * 120, 2200 + screens * 250];
    const archOut: readonly [number, number] = [550, 1200];
    stages.push({
      step: "architecture",
      label: "قرارداد API و معماری داده",
      role: "architect",
      model: archModel,
      estimatedInputTokens: archIn,
      estimatedOutputTokens: archOut,
      maxOutputTokens: 3500,
      estimatedCostToman: [calcToman(archModel, archIn[0], archOut[0]), calcToman(archModel, archIn[1], archOut[1])],
      conservativeReservationToman: calcToman(archModel, 6500, 3500, 2),
    });
  }

  const feModel = resolveQualityProfileModel(profile, "frontend", "frontend");
  const feIn: readonly [number, number] = [2600 + screens * 400, 4800 + screens * 900 + attachTokens];
  const feOut: readonly [number, number] = [3200 + screens * 900, 6800 + screens * 1400];
  stages.push({
    step: "frontend",
    label: "ساخت رابط کاربری و صفحات",
    role: "frontend",
    model: feModel,
    estimatedInputTokens: feIn,
    estimatedOutputTokens: feOut,
    maxOutputTokens: feMaxOut,
    estimatedCostToman: [calcToman(feModel, feIn[0], feOut[0]), calcToman(feModel, feIn[1], feOut[1])],
    conservativeReservationToman: calcToman(feModel, 15500 + screens * 1200, feMaxOut, 2),
  });

  if (needsBackend) {
    if (opts.stagedBackend) {
      const schemaModel = resolveQualityProfileModel(profile, "backend", "backend-schema");
      const schemaIn: readonly [number, number] = [2200, 3800];
      const schemaOut: readonly [number, number] = [500, 1300];
      stages.push({
        step: "backend-schema",
        label: "طراحی اسکیما و جداول SQL",
        role: "backend",
        model: schemaModel,
        estimatedInputTokens: schemaIn,
        estimatedOutputTokens: schemaOut,
        maxOutputTokens: 6000,
        estimatedCostToman: [
          calcToman(schemaModel, schemaIn[0], schemaOut[0]),
          calcToman(schemaModel, schemaIn[1], schemaOut[1]),
        ],
        conservativeReservationToman: calcToman(schemaModel, 14000, 6000, 2),
      });

      const logicModel = resolveQualityProfileModel(profile, "backend", "backend-logic");
      const logicIn: readonly [number, number] = [3200, 5600];
      const logicOut: readonly [number, number] = [1400, 3200];
      stages.push({
        step: "backend-logic",
        label: "پیاده‌سازی منطق سرور و API",
        role: "backend",
        model: logicModel,
        estimatedInputTokens: logicIn,
        estimatedOutputTokens: logicOut,
        maxOutputTokens: 12000,
        estimatedCostToman: [
          calcToman(logicModel, logicIn[0], logicOut[0]),
          calcToman(logicModel, logicIn[1], logicOut[1]),
        ],
        conservativeReservationToman: calcToman(logicModel, 15500, 12000, 2),
      });
    } else {
      const beModel = resolveQualityProfileModel(profile, "backend", "backend");
      const beIn: readonly [number, number] = [2800, 5200];
      const beOut: readonly [number, number] = [1800, 4200];
      stages.push({
        step: "backend",
        label: "پیاده‌سازی سرور و پایگاه‌داده",
        role: "backend",
        model: beModel,
        estimatedInputTokens: beIn,
        estimatedOutputTokens: beOut,
        maxOutputTokens: 16000,
        estimatedCostToman: [calcToman(beModel, beIn[0], beOut[0]), calcToman(beModel, beIn[1], beOut[1])],
        conservativeReservationToman: calcToman(beModel, 14000, 16000, 2),
      });
    }
  }

  return stages;
}

const PROFILE_META: Record<BuildQualityProfileId, { title: string; subtitle: string }> = {
  economy: {
    title: "اقتصادی",
    subtitle: "کمترین هزینه و بالاترین سرعت برای ایده‌های ساده",
  },
  balanced: {
    title: "هوشمند و متعادل",
    subtitle: "ترکیب سبک برای UI و کدنویس قوی برای منطق سرور",
  },
  precise: {
    title: "دقیق و استدلالی",
    subtitle: "مدل استدلالی برای معماری و اسکیما + کدنویس قوی برای سرور",
  },
  flagship: {
    title: "حداکثر دقت (پرچم‌دار)",
    subtitle: "قوی‌ترین مدل‌های مجاز برای پروژه‌های حساس و تراکنشی",
  },
};

/**
 * Produces the complete 4-tier complexity, token, Toman cost, and calibrated quality-fit report
 * for a project before generation starts (0 LLM calls).
 */
export function buildAdvisorReport(
  input: BuildAdvisorInput,
  opts: BuildAdvisorPolicyOptions = {},
): BuildAdvisorReport {
  const complexity = assessProjectComplexity(input);

  const options: BuildProfileOption[] = BUILD_QUALITY_PROFILES.map((id) => {
    const stages = buildStagePlans(input, id, opts);
    const inMin = stages.reduce((sum, s) => sum + s.estimatedInputTokens[0], 0);
    const inMax = stages.reduce((sum, s) => sum + s.estimatedInputTokens[1], 0);
    const outMin = stages.reduce((sum, s) => sum + s.estimatedOutputTokens[0], 0);
    const outMax = stages.reduce((sum, s) => sum + s.estimatedOutputTokens[1], 0);
    const costMin = stages.reduce((sum, s) => sum + s.estimatedCostToman[0], 0);
    const costMax = stages.reduce((sum, s) => sum + s.estimatedCostToman[1], 0);
    const reservation = stages.reduce((sum, s) => sum + s.conservativeReservationToman, 0);
    const recommended = complexity.recommendedProfile === id;
    const fit = qualityFitFor(id, complexity);

    const badge = recommended
      ? "پیشنهاد هوشمند"
      : id === "economy"
        ? "کم‌هزینه‌ترین"
        : id === "flagship"
          ? "حداکثر دقت"
          : null;

    return {
      id,
      title: PROFILE_META[id].title,
      subtitle: PROFILE_META[id].subtitle,
      badge,
      recommended,
      accuracyRange: fit.accuracyRange,
      qualityFitLabel: fit.qualityFitLabel,
      warning: fit.warning,
      estimatedInputTokens: [inMin, inMax],
      estimatedOutputTokens: [outMin, outMax],
      estimatedTotalTokens: [inMin + outMin, inMax + outMax],
      estimatedCostToman: [costMin, costMax],
      estimatedReservationToman: reservation,
      stageCount: stages.length,
      roleModels: profileRoleModels(id),
      stages,
      calibration: { source: "baseline", sampleCount: 0 },
    };
  });

  return {
    kind: input.kind,
    complexity,
    options,
    calibrationSummary: { source: "baseline", totalSamples: 0 },
    tariffUpdatedAt: snapshot.retrievedAt,
    disclaimer:
      "اعداد توکن، مبلغ و بازهٔ دقت برآورد راهنما بر اساس تعرفهٔ مرجع و پیچیدگی پروژه هستند (تضمین قطعی فاکتور یا دقت نیستند) و مصرف واقعی پس از اتمام هر مرحله تسویه می‌شود.",
  };
}

const CALIBRATION_PRIOR_WEIGHT = 5;
const EMPIRICAL_MIN_SAMPLES = 5;

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Applies Bayesian shrinkage calibration from real historical workflow runs
 * (first-pass evaluation success rate + settled Toman cost) onto a baseline advisor report.
 * Small sample sizes are gently blended with the baseline prior so outliers never cause wild swings.
 */
export function applyEmpiricalCalibration(
  report: BuildAdvisorReport,
  statsByProfile: Partial<Record<BuildQualityProfileId, HistoricalProfileStats>>,
): BuildAdvisorReport {
  let totalSamples = 0;
  let hasEmpirical = false;

  const calibratedOptions = report.options.map((opt) => {
    const stats = statsByProfile[opt.id];
    if (!stats || !Number.isFinite(stats.sampleCount) || stats.sampleCount <= 0) {
      return opt;
    }

    const n = Math.floor(stats.sampleCount);
    totalSamples += n;
    const source: CalibrationSource = n >= EMPIRICAL_MIN_SAMPLES ? "empirical" : "blended";
    if (source === "empirical") hasEmpirical = true;

    const weight = n / (CALIBRATION_PRIOR_WEIGHT + n);
    const empiricalFirstPassRate = clampInt((stats.firstPassSuccessCount / n) * 100, 0, 100);
    const priorMid = (opt.accuracyRange[0] + opt.accuracyRange[1]) / 2;
    const blendedMid = priorMid * (1 - weight) + empiricalFirstPassRate * weight;
    const halfWidth = n >= 10 ? 3 : n >= EMPIRICAL_MIN_SAMPLES ? 4 : 5;
    const accLow = clampInt(blendedMid - halfWidth, 45, 96);
    const accHigh = clampInt(blendedMid + halfWidth, Math.min(99, accLow + 2), 99);

    let estimatedCostToman = opt.estimatedCostToman;
    let estimatedReservationToman = opt.estimatedReservationToman;
    let empiricalAvgCostToman: number | undefined;

    if (stats.avgCostToman !== null && Number.isFinite(stats.avgCostToman) && stats.avgCostToman > 0) {
      empiricalAvgCostToman = Math.round(stats.avgCostToman);
      const obsLow =
        stats.p25CostToman !== null && stats.p25CostToman > 0
          ? stats.p25CostToman
          : Math.round(stats.avgCostToman * 0.85);
      const obsHigh =
        stats.p75CostToman !== null && stats.p75CostToman > 0
          ? Math.max(stats.p75CostToman, obsLow)
          : Math.round(stats.avgCostToman * 1.2);
      const calLow = Math.max(1, Math.round(opt.estimatedCostToman[0] * (1 - weight) + obsLow * weight));
      const calHigh = Math.max(calLow, Math.round(opt.estimatedCostToman[1] * (1 - weight) + obsHigh * weight));
      estimatedCostToman = [calLow, calHigh];
      // Never shrink the conservative safety reservation below the static worst-case bound.
      estimatedReservationToman = Math.max(opt.estimatedReservationToman, Math.ceil(calHigh * 2));
    }

    return {
      ...opt,
      accuracyRange: [accLow, accHigh] as const,
      qualityFitLabel: qualityFitLabelFor((accLow + accHigh) / 2),
      estimatedCostToman,
      estimatedReservationToman,
      calibration: {
        source,
        sampleCount: n,
        empiricalFirstPassRate,
        ...(empiricalAvgCostToman !== undefined ? { empiricalAvgCostToman } : {}),
      },
    };
  });

  const summarySource: CalibrationSource = hasEmpirical
    ? "empirical"
    : totalSamples > 0
      ? "blended"
      : "baseline";

  return {
    ...report,
    options: calibratedOptions,
    calibrationSummary: {
      source: summarySource,
      totalSamples,
    },
  };
}
