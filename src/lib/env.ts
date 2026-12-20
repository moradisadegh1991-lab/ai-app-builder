// Server-side environment access. Values are read lazily so that `next build`
// does not fail when secrets are only available at runtime.

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name];
  return value ? value : undefined;
}

export const env = {
  databaseUrl: () => required("DATABASE_URL"),
  // OAuth, payment and agent URLs are built from this, so a wrong value (e.g. the
  // localhost default in production) breaks sign-in with redirect_uri_mismatch.
  appUrl: () => {
    const url = optional("APP_URL");
    if (!url) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("APP_URL is not set. Set it to the public address of this site, e.g. https://idea2app.vercel.app");
      }
      return "http://localhost:3000";
    }
    return url.replace(/\/+$/, "");
  },
  encryptionKey: () => required("ENCRYPTION_KEY"),
  sessionSecret: () => required("SESSION_SECRET"),
  githubClientId: () => required("GITHUB_CLIENT_ID"),
  githubClientSecret: () => required("GITHUB_CLIENT_SECRET"),
  githubConfigured: () => Boolean(optional("GITHUB_CLIENT_ID") && optional("GITHUB_CLIENT_SECRET")),
  // Google sign-in is optional; the button only appears when both are set.
  googleClientId: () => optional("GOOGLE_CLIENT_ID"),
  googleClientSecret: () => optional("GOOGLE_CLIENT_SECRET"),
  // Cloudflare Turnstile on the e-mail code request (optional; both keys enable it).
  turnstileSiteKey: () => optional("TURNSTILE_SITE_KEY"),
  turnstileSecretKey: () => optional("TURNSTILE_SECRET_KEY"),
  // Comma-separated e-mails of developer accounts that get the unlimited plan.
  unlimitedEmails: () =>
    (optional("UNLIMITED_EMAILS") ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  // Optional OpenAI-compatible gateway (e.g. Liara AI) that serves all three providers with one key.
  aiGatewayBaseUrl: () => optional("AI_GATEWAY_BASE_URL")?.replace(/\/+$/, ""),
  aiGatewayKey: () => optional("AI_GATEWAY_API_KEY"),
  // Phase 1 opt-in internal LiteLLM proxy (http://litellm:4000/v1 or http://127.0.0.1:4000/v1).
  litellmBaseUrl: () => optional("LITELLM_BASE_URL")?.replace(/\/+$/, ""),
  litellmApiKey: () => optional("LITELLM_API_KEY") ?? optional("LITELLM_MASTER_KEY"),
  redisUrl: () => optional("REDIS_URL"),
  avalaiApiKey: () => optional("AVALAI_API_KEY"),
  avalaiBaseUrl: () => (optional("AVALAI_BASE_URL") ?? "https://api.avalai.ir").replace(/\/+$/, ""),
  openaiKey: () => optional("OPENAI_API_KEY"),
  anthropicKey: () => optional("ANTHROPIC_API_KEY"),
  geminiKey: () => optional("GEMINI_API_KEY"),
  openaiModel: () => optional("OPENAI_MODEL") ?? "gpt-5",
  anthropicModel: () => optional("ANTHROPIC_MODEL") ?? "claude-opus-5-5",
  geminiModel: () => optional("GEMINI_MODEL") ?? "gemini-2.5-pro",
  // E-mail: Resend is used when its key is set, otherwise SMTP.
  mailFrom: () => optional("MAIL_FROM") ?? "Idea2App AI <no-reply@example.com>",
  resendApiKey: () => optional("RESEND_API_KEY"),
  smtpHost: () => optional("SMTP_HOST"),
  smtpPort: () => Number(optional("SMTP_PORT") ?? "587"),
  smtpUser: () => optional("SMTP_USER"),
  smtpPass: () => optional("SMTP_PASS"),
  // Payments
  zarinpalMerchantId: () => optional("ZARINPAL_MERCHANT_ID"),
  zarinpalSandbox: () => {
    const raw = optional("ZARINPAL_SANDBOX")?.trim().toLowerCase();
    return raw === "1" || raw === "true";
  },
  telegramFxAlertWebhookUrl: () => optional("TELEGRAM_FX_ALERT_WEBHOOK_URL"),
  telegramFxAlertChatId: () => optional("TELEGRAM_FX_ALERT_CHAT_ID"),
  fxHedgeThresholdToman: () => {
    const parsed = Number(optional("FX_HEDGE_THRESHOLD_TOMAN") ?? "20000000");
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 20_000_000;
  },
  usdToToman: () => Number(optional("USD_TO_TOMAN") ?? "0"),
  // Multi-Gateway: Zibal (Iranian Shaparak) & OxaPay (International USDT/Crypto)
  zibalMerchantId: () => optional("ZIBAL_MERCHANT_ID") ?? (optional("ZIBAL_SANDBOX") === "true" || optional("ZIBAL_SANDBOX") === "1" ? "zibal" : undefined),
  zibalSandbox: () => optional("ZIBAL_SANDBOX") === "true" || optional("ZIBAL_SANDBOX") === "1",
  oxapayMerchantApiKey: () => optional("OXAPAY_MERCHANT_API_KEY"),
  stripeSecretKey: () => optional("STRIPE_SECRET_KEY"),
  stripeWebhookSecret: () => optional("STRIPE_WEBHOOK_SECRET"),
  // Economy models for the free plan (cheaper per token).
  openaiEconomyModel: () => optional("OPENAI_ECONOMY_MODEL") ?? "gpt-5-mini",
  anthropicEconomyModel: () => optional("ANTHROPIC_ECONOMY_MODEL") ?? "claude-haiku-5-5",
  geminiEconomyModel: () => optional("GEMINI_ECONOMY_MODEL") ?? "gemini-2.5-flash",
  neonApiKey: () => optional("NEON_API_KEY"),
  neonOrgId: () => optional("NEON_ORG_ID"),
  // Managed cloud APK builder (platform-owned GitHub token + optional organization so users need no GitHub account).
  managedApkGithubToken: () => optional("MANAGED_APK_GITHUB_TOKEN"),
  managedApkGithubOrg: () => optional("MANAGED_APK_GITHUB_ORG"),
  managedApkConfigured: () => Boolean(optional("MANAGED_APK_GITHUB_TOKEN")),
  // Optional DNS targets shown in the Custom Domain (.ir / .com) setup wizard.
  managedCnameTarget: () => optional("MANAGED_CNAME_TARGET"),
  managedServerIp: () => optional("MANAGED_SERVER_IP"),
  // Phase 3: Self-hosted Sandpack, Ephemeral Docker Build Worker & S3 Object Storage.
  sandpackBundlerUrl: () =>
    (optional("NEXT_PUBLIC_SANDPACK_BUNDLER_URL") ?? "https://bundler.idea2app.ir").replace(/\/+$/, ""),
  s3Endpoint: () => optional("S3_ENDPOINT")?.replace(/\/+$/, ""),
  s3Region: () => optional("S3_REGION") ?? "ir-thr-at1",
  s3Bucket: () => optional("S3_BUCKET"),
  s3AccessKeyId: () => optional("S3_ACCESS_KEY_ID"),
  s3SecretAccessKey: () => optional("S3_SECRET_ACCESS_KEY"),
  s3PublicBaseUrl: () => optional("S3_PUBLIC_BASE_URL")?.replace(/\/+$/, ""),
  pnpmStoreDir: () => optional("PNPM_STORE_DIR") ?? "/var/lib/pnpm-store",
  buildWorkerImage: () => optional("BUILD_WORKER_IMAGE") ?? "idea2app-builder:latest",
  buildTmpRoot: () => optional("BUILD_TMP_ROOT") ?? "/tmp/builds",
  isProduction: () => process.env.NODE_ENV === "production",
};
