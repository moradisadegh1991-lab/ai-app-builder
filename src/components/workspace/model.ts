import { AGENT_LABELS } from "@/lib/agents/contracts";
import type { ProjectView } from "@/lib/projects";
import { friendlyError } from "../friendly-error";
import type { IconName } from "../ui/Icon";

// Derives the workspace navigation, step states and the suggested next action from the real
// project view. Pure functions: no fetching, no invented data.

export type SectionId = "overview" | "requirements" | "code" | "preview" | "build" | "deploy";

export type StepState = "done" | "current" | "todo" | "locked" | "error" | "running";

export interface WorkspaceSection {
  id: SectionId;
  label: string;
  icon: IconName;
  state: StepState;
  /** Short status line shown under the label in the navigation. */
  hint: string;
}

/**
 * Where a deployment really is. Vercel and VPS keep their own vocabularies:
 *  - Vercel: idle -> provisioning (database + project being created) -> deploying (Vercel build) -> ready | failed
 *  - VPS:    idle -> waiting (installer not run yet) -> deploying -> ready | failed
 *  - device: ready once the APK build succeeded.
 */
export type DeployPhase = "idle" | "provisioning" | "deploying" | "waiting" | "ready" | "failed";

export interface DeployInfo {
  target: "device" | "vercel" | "vps";
  phase: DeployPhase;
  /** Short status, e.g. for badges and the navigation hint. */
  label: string;
  /** One sentence about what is happening now, from real data only. */
  description: string;
  /** Ready, but something needs attention (a VPS agent that stopped reporting). */
  attention?: boolean;
}

export interface WorkspaceFacts {
  specApproved: boolean;
  hasCode: boolean;
  isWebsite: boolean;
  buildRunning: boolean;
  buildSucceeded: boolean;
  buildFailed: boolean;
  deploy: DeployInfo;
  deployRunning: boolean;
  deployReady: boolean;
  deployFailed: boolean;
  /** Deployed website URL when the website is live on Vercel or a VPS. */
  previewUrl: string | null;
}

function safeUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//.test(url) ? url : null;
}

export function deployInfo(project: ProjectView): DeployInfo {
  if (project.hosting === "vercel") {
    const d = project.deployment;
    const needsBackend = Boolean(project.spec?.needsBackend);
    if (!d) return { target: "vercel", phase: "idle", label: "آماده استقرار", description: "هنوز استقراری برای این پروژه ثبت نشده است." };
    switch (d.status) {
      case "provisioning":
        return {
          target: "vercel",
          phase: "provisioning",
          label: "در حال آماده‌سازی",
          description: `${needsBackend ? "دیتابیس Neon و پروژهٔ Vercel" : "پروژهٔ Vercel"} در حال ساخته شدن است؛ هنوز استقرار شروع نشده است.`,
        };
      case "deploying":
        return { target: "vercel", phase: "deploying", label: "در حال استقرار", description: "Vercel در حال Build و انتشار است؛ نشانی پس از آماده شدن نمایش داده می‌شود." };
      case "ready":
        return {
          target: "vercel",
          phase: "ready",
          label: "منتشر شده",
          description: safeUrl(d.url) ? "سایت روی Vercel منتشر شده و در دسترس است." : "استقرار تمام شده اما نشانی معتبری ثبت نشده است.",
        };
      case "failed":
        return { target: "vercel", phase: "failed", label: "استقرار ناموفق", description: "ساخت زیرساخت یا استقرار با خطا متوقف شد؛ پیام خطا را بخوانید و دوباره تلاش کنید." };
      default:
        return { target: "vercel", phase: "idle", label: d.status, description: "" };
    }
  }

  if (project.hosting === "vps") {
    const v = project.vps;
    if (!v) return { target: "vps", phase: "idle", label: "سروری متصل نیست", description: "دستور نصب را بسازید و روی سرور اجرا کنید." };
    if (!v.registered || v.status === "pending") {
      return { target: "vps", phase: "waiting", label: "منتظر نصب روی سرور", description: "دستور نصب را روی سرور اجرا کنید؛ این صفحه خودکار به‌روز می‌شود." };
    }
    if (v.status === "deploying") return { target: "vps", phase: "deploying", label: "در حال استقرار روی سرور", description: "ایجنت در حال دریافت، Build و راه‌اندازی آخرین نسخه است." };
    if (v.status === "online") {
      return v.stale
        ? { target: "vps", phase: "ready", label: "فعال، بدون گزارش اخیر", description: "ایجنت بیش از ۱۰ دقیقه گزارشی نفرستاده؛ ممکن است سرور خاموش یا بدون اینترنت باشد.", attention: true }
        : { target: "vps", phase: "ready", label: "فعال", description: "سایت روی سرور شما در دسترس است." };
    }
    if (v.status === "error") return { target: "vps", phase: "failed", label: "استقرار ناموفق", description: "استقرار روی سرور با خطا متوقف شد؛ گزارش را ببینید یا اصلاح خودکار را اجرا کنید." };
    return { target: "vps", phase: "idle", label: v.status, description: "" };
  }

  const built = project.build?.status === "completed" && project.build.conclusion === "success";
  return built
    ? { target: "device", phase: "ready", label: "آماده نصب", description: "فایل APK ساخته شده و آمادهٔ دانلود است." }
    : { target: "device", phase: "idle", label: "اجرا روی گوشی", description: "پس از موفق شدن Build، APK قابل دانلود می‌شود." };
}

export function workspaceFacts(project: ProjectView): WorkspaceFacts {
  const build = project.build;
  const deployment = project.deployment;
  const vps = project.vps;
  const isWebsite = project.kind === "website";

  const buildRunning = Boolean(build && build.status !== "completed");
  const buildSucceeded = build?.status === "completed" && build.conclusion === "success";
  const buildFailed = build?.status === "completed" && build.conclusion === "failure";

  const deploy = deployInfo(project);
  const deployRunning = deploy.phase === "provisioning" || deploy.phase === "deploying";
  const deployReady = deploy.phase === "ready";
  const deployFailed = deploy.phase === "failed";
  // A URL is offered only once the deployment really is ready; never while it is still being built.
  const externalLiveUrl = project.hosting === "vercel" ? (deployReady ? safeUrl(deployment?.url) : null) : project.hosting === "vps" ? (deployReady ? safeUrl(vps?.url) : null) : null;
  const managedLivePath =
    project.managedPublish?.status === "live" && project.managedPublish.previewPath.startsWith("/sites/")
      ? project.managedPublish.previewPath
      : null;
  const liveUrl = externalLiveUrl ?? managedLivePath;

  return {
    specApproved: Boolean(project.specApprovedAt),
    hasCode: Boolean(project.generation?.files.length) && project.generation?.kind !== "spec",
    isWebsite,
    buildRunning,
    buildSucceeded,
    buildFailed,
    deploy,
    deployRunning,
    deployReady,
    deployFailed,
    previewUrl: isWebsite ? liveUrl : null,
  };
}

/** Where the user should be now: the first unfinished step of the lifecycle. */
export function currentSection(project: ProjectView, facts = workspaceFacts(project)): SectionId {
  if (!facts.specApproved) return "requirements";
  if (!facts.hasCode) return "code";
  const managedDone = project.build?.provider === "managed" && !project.build.isOutdated;
  if (!facts.buildSucceeded || (project.status !== "pushed" && !managedDone)) return "build";
  if (project.hosting !== "none" && !facts.deployReady) return "deploy";
  return "overview";
}

export function deployLabel(project: ProjectView) {
  if (project.hosting === "none") return "اجرا روی گوشی";
  if (project.hosting === "vercel") return "Vercel + Neon";
  return project.vpsProvider === "own" ? "VPS شخصی" : "VPS رایگان";
}

export function workspaceSections(project: ProjectView, busy: boolean): WorkspaceSection[] {
  const f = workspaceFacts(project);
  const generating = project.status === "generating" || busy;
  const current = currentSection(project, f);
  const mark = (id: SectionId, done: boolean, locked: boolean, error = false, running = false): StepState => {
    if (error) return "error";
    if (running) return "running";
    if (done) return "done";
    if (locked) return "locked";
    return id === current ? "current" : "todo";
  };

  const sections: WorkspaceSection[] = [
    { id: "overview", label: "نمای کلی", icon: "grid", state: "todo", hint: "خلاصه و اقدام بعدی" },
    {
      id: "requirements",
      label: "نیازمندی‌ها",
      icon: "list",
      state: mark("requirements", f.specApproved, false, false, generating && !project.spec),
      hint: f.specApproved ? "تأیید شده" : project.spec ? "منتظر تأیید" : "تحلیل نشده",
    },
    {
      id: "code",
      label: "کد پروژه",
      icon: "code",
      state: mark("code", f.hasCode, !f.specApproved, false, generating && f.specApproved && !f.hasCode),
      hint: f.hasCode ? `${(project.generation?.files.length ?? 0).toLocaleString("fa-IR")} فایل` : f.specApproved ? "آماده تولید" : "قفل",
    },
  ];

  if (f.previewUrl) {
    sections.push({ id: "preview", label: "پیش‌نمایش زنده", icon: "eye", state: "done", hint: "نسخه منتشرشده" });
  }

  const managedBuild = project.build?.provider === "managed";
  const buildDone = f.buildSucceeded && (project.status === "pushed" || (managedBuild && !project.build?.isOutdated));

  sections.push(
    {
      id: "build",
      label: f.isWebsite ? "GitHub و Build" : "ساخت APK",
      icon: f.isWebsite ? "git-branch" : "smartphone",
      state: mark("build", buildDone, !f.hasCode, f.buildFailed, f.buildRunning),
      hint: project.build
        ? f.buildRunning
          ? managedBuild
            ? "بیلد ابری در حال اجرا"
            : "در حال اجرا"
          : f.buildSucceeded
            ? managedBuild && project.build.isOutdated
              ? "نسخهٔ جدید آمادهٔ بیلد"
              : managedBuild
                ? "APK آمادهٔ دانلود"
                : "Build موفق"
            : f.buildFailed
              ? "Build ناموفق"
              : "پایان یافت"
        : project.repo
          ? "در GitHub"
          : f.hasCode
            ? f.isWebsite
              ? "آماده ارسال"
              : project.cloudApk?.configured
                ? "بیلد ابری آماده"
                : "آماده ساخت"
            : "قفل",
    },
    {
      id: "deploy",
      label: "استقرار",
      icon: project.hosting === "none" ? "smartphone" : project.hosting === "vercel" ? "cloud" : "server",
      state:
        project.hosting === "none"
          ? mark("deploy", f.buildSucceeded, !f.hasCode)
          : mark("deploy", f.deployReady, !project.repo, f.deployFailed, f.deployRunning),
      hint: f.deploy.phase === "idle" ? deployLabel(project) : f.deploy.label,
    },
  );

  return sections;
}

export interface NextAction {
  title: string;
  description: string;
  section: SectionId;
  /** Work is in progress on the server (build, provisioning, deployment): the UI shows a spinner. */
  running?: boolean;
}

/** One concrete suggestion derived from the lifecycle, shown in the activity panel and overview. */
export function nextAction(project: ProjectView, githubConnected: boolean): NextAction {
  const f = workspaceFacts(project);
  const product = f.isWebsite ? "سایت" : "اپ";
  if (!project.spec) {
    return { title: "تحلیل ایده", description: "هوش مصنوعی ایده را به صفحات، قابلیت‌ها و مدل داده تبدیل می‌کند.", section: "requirements" };
  }
  if (!f.specApproved) {
    return { title: "بررسی و تأیید نیازمندی‌ها", description: "قبل از تولید کد، نیازمندی‌ها را بخوانید و در صورت نیاز اصلاح کنید.", section: "requirements" };
  }
  if (!f.hasCode) {
    return { title: `تولید کد ${product}`, description: "کد کامل پروژه بر اساس نیازمندی‌های تأییدشده ساخته می‌شود.", section: "code" };
  }
  const managedBuild = project.build?.provider === "managed";
  const cloudApkReady = !f.isWebsite && Boolean(project.cloudApk?.configured);

  if (f.buildRunning) {
    return {
      title: managedBuild ? "بیلد ابری APK در حال اجراست" : "Build در حال اجراست",
      description: "وضعیت هر چند ثانیه خودکار به‌روز می‌شود.",
      section: "build",
      running: true,
    };
  }
  if (f.buildFailed) {
    return { title: "اصلاح خطای Build", description: "گزارش خطا را به هوش مصنوعی بدهید تا کد را اصلاح و دوباره Build کند.", section: "build" };
  }
  if (!githubConnected) {
    if (managedBuild && f.buildSucceeded && project.build?.isOutdated) {
      return {
        title: "ساخت APK از نسخهٔ جدید",
        description: "کد پروژه تغییر کرده است؛ با ۱ کلیک نسخهٔ جدید فایل نصب اندروید را بسازید.",
        section: "build",
      };
    }
    if (managedBuild && f.buildSucceeded) {
      if (project.hosting === "none") {
        return { title: "نصب APK روی گوشی", description: "فایل APK آماده دانلود مستقیم است.", section: "build" };
      }
    } else if (cloudApkReady) {
      return {
        title: "ساخت ابری APK (بدون نیاز به GitHub)",
        description: "با ۱ کلیک فایل نصب اندروید (.apk) را روی زیرساخت ابری پلتفرم بسازید و دانلود کنید.",
        section: "build",
      };
    } else {
      return { title: "اتصال GitHub", description: "کد در یک مخزن خصوصی در حساب شما ذخیره و همان‌جا Build می‌شود.", section: "build" };
    }
  }
  if (project.status !== "pushed" && !(managedBuild && f.buildSucceeded && !project.build?.isOutdated)) {
    if (managedBuild && project.build?.isOutdated) {
      return {
        title: "ساخت APK از نسخهٔ جدید",
        description: "کد پروژه تغییر کرده است؛ نسخهٔ جدید فایل APK را بسازید یا به GitHub ارسال کنید.",
        section: "build",
      };
    }
    return { title: project.repo ? "ارسال نسخه جدید به GitHub" : "ساخت مخزن و شروع Build", description: "آخرین نسخه کد هنوز در GitHub ثبت نشده است.", section: "build" };
  }
  if (!f.buildSucceeded) {
    return { title: "Build در انتظار", description: "Build برای آخرین Commit هنوز گزارش نشده است.", section: "build" };
  }
  if (project.hosting === "none") {
    return { title: "نصب APK روی گوشی", description: "فایل APK آماده دانلود است.", section: "build" };
  }
  switch (f.deploy.phase) {
    case "failed":
      return f.deploy.target === "vps"
        ? { title: "بررسی خطای استقرار", description: "گزارش استقرار را ببینید یا اصلاح خودکار را اجرا کنید.", section: "deploy" }
        : { title: "بررسی خطای استقرار", description: "پیام خطا را در بخش استقرار بخوانید، تنظیمات Vercel و Neon را بررسی کنید و دوباره تلاش کنید.", section: "deploy" };
    case "provisioning":
      return { title: "آماده‌سازی زیرساخت در حال انجام است", description: f.deploy.description, section: "deploy", running: true };
    case "deploying":
      return { title: "استقرار در حال انجام است", description: f.deploy.description, section: "deploy", running: true };
    case "waiting":
      return { title: "نصب ایجنت روی سرور", description: f.deploy.description, section: "deploy" };
    case "idle":
      return { title: `انتشار ${product}`, description: `${deployLabel(project)} را راه‌اندازی کنید.`, section: "deploy" };
    default:
      break;
  }
  // An agent that stopped reporting is not announced as a healthy, published site.
  if (f.deploy.attention) {
    return { title: "بررسی وضعیت سرور", description: f.deploy.description, section: "deploy" };
  }
  // "Ready" without a usable address must not be announced as a live site.
  if (f.isWebsite && f.deploy.target !== "device" && !f.previewUrl) {
    return { title: "استقرار تمام شد", description: f.deploy.description, section: "deploy" };
  }
  return {
    title: `${product} منتشر شده است`,
    description: "برای تغییرات بعدی از «ویرایش با هوش مصنوعی» استفاده کنید.",
    section: f.previewUrl ? "preview" : "overview",
  };
}

export type WorkspaceError = {
  message: string;
  source: "sync" | "request";
} | null;

/** Derives the initial synced error from a server-rendered project view. */
export function initialWorkspaceError(project: ProjectView): WorkspaceError {
  if (project.workflow?.status === "failed" && project.workflow.error) {
    return { message: project.workflow.error, source: "sync" };
  }
  if (project.lastError) {
    return { message: project.lastError, source: "sync" };
  }
  return null;
}

/**
 * Reconciles local workspace error state when a fresher project snapshot arrives from
 * useProjectSync (or an authoritative mutation response):
 * - If the newly synced workflow is failed with an error, surface that failure.
 * - If the current error came from a fresh user-initiated request, preserve it so background
 *   polling never hides a request error.
 * - Otherwise (stale synced error), clear it once the workflow moves to queued/running/succeeded
 *   or once project.lastError is cleared.
 */
export function reconcileSyncedError(current: WorkspaceError, nextProject: ProjectView): WorkspaceError {
  const wf = nextProject.workflow;
  if (wf?.status === "failed") {
    const failedTaskError = wf.tasks.find((task) => task.status === "failed")?.error ?? null;
    const message = wf.error ?? failedTaskError ?? nextProject.lastError;
    if (message) return { message, source: "sync" };
  }

  if (current?.source === "request") {
    return current;
  }

  if (wf && ["queued", "running", "succeeded", "cancelled"].includes(wf.status)) {
    return null;
  }

  return nextProject.lastError ? { message: nextProject.lastError, source: "sync" } : null;
}

export interface WorkspacePrimaryState {
  eyebrow: string;
  title: string;
  description: string;
  actionLabel: string;
  actionKind: "resume-workflow" | "navigate";
  targetSection: SectionId;
  /** True while a background workflow, build, or deployment is in progress. */
  running: boolean;
  /** True only while an immediate button request is in flight (blocks double-submit). */
  actionLoading: boolean;
  tone: "brand" | "info" | "warning" | "danger" | "success";
  statusText: string;
  /** Actionable user-facing cause of the latest workflow/project error, if any. */
  errorSummary: string | null;
  /** Explicit recovery hint paired with errorSummary. */
  errorSolution: string | null;
  /** Specialist role where the workflow failed, when known. */
  failedStageLabel: string | null;
  settlementPending: boolean;
  verificationPending: boolean;
  completedSteps: number;
  totalSteps: number;
  checkpointCount: number;
}

/**
 * Derives the top-of-workspace state and the single primary next action from real workflow,
 * cost settlement, error, and lifecycle fields. Never reports success while settlement or
 * verification is still pending, and keeps navigation actions clickable during background runs.
 */
export function workspacePrimaryState(
  project: ProjectView,
  githubConnected: boolean,
  busyMessage: string | null = null,
  currentError: WorkspaceError | string | null = null,
): WorkspacePrimaryState {
  const sections = workspaceSections(project, Boolean(busyMessage));
  const pipeline = sections.filter((section) => section.id !== "overview" && section.id !== "preview");
  const completedSteps = pipeline.filter((section) => section.state === "done").length;
  const totalSteps = pipeline.length;
  const next = nextAction(project, githubConnected);

  const wf = project.workflow;
  const teamActive = Boolean(wf && (wf.status === "queued" || wf.status === "running"));
  const wfFailed = wf?.status === "failed";
  const checkpointCount = wf ? wf.tasks.filter((task) => task.status === "succeeded").length : 0;
  const failedTask = wf ? wf.tasks.find((task) => task.status === "failed") : undefined;
  const failedStageLabel = failedTask
    ? (AGENT_LABELS[failedTask.role as keyof typeof AGENT_LABELS] ?? failedTask.role)
    : null;

  const normalizedError: WorkspaceError =
    typeof currentError === "string"
      ? { message: currentError, source: "request" }
      : currentError;
  const isRequestError = normalizedError?.source === "request";
  const rawError =
    normalizedError?.message ??
    (wfFailed ? (wf?.error ?? failedTask?.error ?? null) : !teamActive ? (project.lastError ?? null) : null);
  const errorSummary = !busyMessage && (isRequestError || !teamActive) && rawError ? friendlyError(rawError) : null;
  const errorSolution = errorSummary
    ? wfFailed
      ? checkpointCount > 0
        ? `${checkpointCount.toLocaleString("fa-IR")} مرحله در Checkpoint ذخیره شده است؛ با دکمهٔ «بازیابی و ادامه از Checkpoint» بدون تکرار مراحل قبلی ادامه دهید.`
        : "پس از بررسی علت خطا، با دکمهٔ «بازیابی و ادامه از Checkpoint» اجرا را دوباره آغاز کنید یا اتصال‌ها را بررسی نمایید."
      : "خطا را برطرف کنید و همین مرحله را دوباره اجرا نمایید."
    : null;

  const settlementPending = (project.cost?.heldCalls ?? 0) > 0;
  const verificationPending = Boolean(
    wf && (teamActive || (wf.status === "succeeded" && wf.evaluation && wf.evaluation.status !== "passed")),
  );

  if (busyMessage) {
    return {
      eyebrow: "وضعیت فعلی",
      title: next.title,
      description: busyMessage,
      actionLabel: "در حال اجرا…",
      actionKind: "navigate",
      targetSection: next.section,
      running: true,
      actionLoading: true,
      tone: "info",
      statusText: "در حال پردازش",
      errorSummary: null,
      errorSolution: null,
      failedStageLabel: null,
      settlementPending,
      verificationPending,
      completedSteps,
      totalSteps,
      checkpointCount,
    };
  }

  if (teamActive && wf) {
    const runningTask = wf.tasks.find((task) => task.status === "running");
    const runningRoleLabel = runningTask
      ? (AGENT_LABELS[runningTask.role as keyof typeof AGENT_LABELS] ?? runningTask.role)
      : null;
    return {
      eyebrow: "وضعیت تیم هوش مصنوعی",
      title: wf.status === "queued" ? "درخواست در صف اجراست" : "تیم هوشمند در حال کار است",
      description: runningRoleLabel
        ? `مرحله فعال: ${runningRoleLabel} — پیشرفت خودکار ذخیره می‌شود و نیازی به باز نگه داشتن صفحه نیست.`
        : "کار در پس‌زمینه ادامه دارد و وضعیت به‌صورت خودکار به‌روزرسانی می‌شود.",
      actionLabel: "مشاهده مرحله فعلی",
      actionKind: "navigate",
      targetSection: next.section,
      running: true,
      // Keep navigation clickable while background workflow runs.
      actionLoading: false,
      tone: "info",
      statusText: wf.status === "queued" ? "در صف" : "در حال کار",
      errorSummary: isRequestError ? errorSummary : null,
      errorSolution: isRequestError ? errorSolution : null,
      failedStageLabel: null,
      settlementPending,
      verificationPending,
      completedSteps,
      totalSteps,
      checkpointCount,
    };
  }

  if (wfFailed && wf) {
    return {
      eyebrow: "نیاز به اقدام",
      title: failedStageLabel ? `توقف در مرحلهٔ ${failedStageLabel}` : "اجرای تیم متوقف شد",
      description:
        errorSolution ??
        "خطای ثبت‌شده را بررسی کنید و اجرای تیم را از همین نقطه دوباره آغاز کنید.",
      actionLabel: "بازیابی و ادامه از Checkpoint",
      actionKind: "resume-workflow",
      targetSection: next.section,
      running: false,
      actionLoading: false,
      tone: "danger",
      statusText: "نیاز به بررسی",
      errorSummary,
      errorSolution,
      failedStageLabel,
      settlementPending,
      verificationPending,
      completedSteps,
      totalSteps,
      checkpointCount,
    };
  }

  const allDone = completedSteps === totalSteps && !next.running;
  const canCelebrate = allDone && !settlementPending && !verificationPending && !errorSummary;

  return {
    eyebrow: errorSummary ? "نیاز به بررسی" : "اقدام بعدی",
    title: next.title,
    description: next.description,
    actionLabel: next.running ? "مشاهده وضعیت فعلی" : allDone ? "مشاهده خروجی" : "رفتن به این مرحله",
    actionKind: "navigate",
    targetSection: next.section,
    running: Boolean(next.running),
    // Navigation remains clickable even while a remote build/deploy is running.
    actionLoading: false,
    tone: errorSummary
      ? "danger"
      : canCelebrate
        ? "success"
        : settlementPending || verificationPending
          ? "warning"
          : next.running
            ? "info"
            : "brand",
    statusText: errorSummary
      ? "خطا در آخرین عملیات"
      : canCelebrate
        ? "آماده و تأییدشده"
        : settlementPending
          ? "در انتظار تسویه مصرف"
          : verificationPending
            ? "در انتظار تأیید بازبینی"
            : next.running
              ? "در حال اجرا"
              : `مرحله ${Math.min(completedSteps + 1, totalSteps).toLocaleString("fa-IR")} از ${totalSteps.toLocaleString("fa-IR")}`,
    errorSummary,
    errorSolution,
    failedStageLabel: null,
    settlementPending,
    verificationPending,
    completedSteps,
    totalSteps,
    checkpointCount,
  };
}
