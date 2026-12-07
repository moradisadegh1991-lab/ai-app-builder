"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Progress, Select, Spinner } from "glisse";
import type { ProjectView } from "@/lib/projects";
import { api, type ProviderInfo, type ProvidersResponse } from "./api";
import { friendlyError } from "./friendly-error";
import { StatusBadge } from "./StatusBadge";
import { Icon } from "./ui/Icon";
import { SpotlightCard, StepJourneyStrip, type JourneyStepItem } from "./ui/StudioEffects";
import { TONE_BADGE } from "./ui/status";
import { ActivityPanel } from "./workspace/ActivityPanel";
import { AgentModelPreferences } from "./workspace/AgentModelPreferences";
import { AgentTeamPanel } from "./workspace/AgentTeamPanel";
import { BuildSection } from "./workspace/BuildSection";
import { CodeSection } from "./workspace/CodeSection";
import { CostEstimate } from "./workspace/CostEstimate";
import { VisualStudio } from "./workspace/VisualStudio";
import { CloudDeploySection, LocalDeploySection, VpsDeploySection } from "./workspace/DeploySection";
import { CustomDomainCard } from "./workspace/CustomDomainCard";
import { InstantPublishCard } from "./workspace/InstantPublishCard";
import { ProjectAnalyticsCard } from "./workspace/ProjectAnalyticsCard";
import {
  currentSection,
  initialWorkspaceError,
  nextAction,
  reconcileSyncedError,
  workspaceFacts,
  workspacePrimaryState,
  workspaceSections,
  type SectionId,
  type WorkspaceError,
} from "./workspace/model";
import { OverviewSection } from "./workspace/OverviewSection";
import { PreviewSection } from "./workspace/PreviewSection";
import { RequirementsSection } from "./workspace/RequirementsSection";
import { WorkspaceNav } from "./workspace/WorkspaceNav";
import { readTriggeredBuild, safeStorage, shouldAutoFix, writeTriggeredBuild } from "./workspace/autofix";
import { ResponseGate } from "./workspace/sync";
import { useAutoFixPreference } from "./workspace/useAutoFixPreference";
import { useProjectSync } from "./workspace/useProjectSync";

type Busy = null | "spec" | "approve" | "code" | "modules" | "publish" | "cloudApk" | "restore" | "github" | "rebuild" | "fix" | "edit" | "cloud";

const BUSY_MESSAGES: Record<Exclude<Busy, null>, string> = {
  spec: "هوش مصنوعی در حال تحلیل ایده است (معمولاً کمتر از یک دقیقه)…",
  approve: "در حال ذخیره…",
  code: "موتور هوشمند در حال ساخت و اعتبارسنجی کد است (معمولاً ۳۰ تا ۹۰ ثانیه)…",
  modules: "در حال نصب و اعتبارسنجی ماژول‌های کسب‌وکار…",
  publish: "در حال آماده‌سازی و انتشار فوری روی ساب‌دامین مدیریت‌شده…",
  cloudApk: "در حال ارسال کد به زیرساخت بیلد ابری برای ساخت فایل APK…",
  restore: "در حال بازگردانی نسخهٔ انتخاب‌شده…",
  github: "در حال ساخت Repository و ثبت کد در GitHub…",
  rebuild: "در حال شروع Build جدید…",
  fix: "هوش مصنوعی در حال بررسی گزارش خطا و اصلاح کد است…",
  edit: "هوش مصنوعی در حال اعمال تغییر روی کد است؛ بعد از آن Build جدید شروع می‌شود…",
  cloud: "در حال ساخت دیتابیس Neon و پروژه Vercel…",
};

const SECTION_IDS: SectionId[] = ["overview", "requirements", "code", "preview", "build", "deploy"];

function isAiProviderId(value: string): value is ProviderInfo["id"] {
  return value === "openai" || value === "anthropic" || value === "gemini";
}

export function ProjectWorkspace({
  initialProject,
  githubConnected,
}: {
  initialProject: ProjectView;
  githubConnected: boolean;
}) {
  const [project, setProject] = useState(initialProject);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [provider, setProvider] = useState<ProviderInfo["id"]>(
    isAiProviderId(initialProject.aiProvider) ? initialProject.aiProvider : "openai",
  );
  const [busy, setBusy] = useState<Busy>(null);
  const [errorState, setErrorState] = useState<WorkspaceError>(() => initialWorkspaceError(initialProject));
  const [section, setSection] = useState<SectionId>(() => currentSection(initialProject));
  const [estimate, setEstimate] = useState<{ kind: "spec" | "code"; feedback?: string } | null>(null);
  const [showAdvancedEngine, setShowAdvancedEngine] = useState(false);
  const error = errorState?.message ?? null;

  const setRequestError = useCallback((message: string | null) => {
    setErrorState(message ? { message, source: "request" } : null);
  }, []);

  const applySyncedProject = useCallback((nextProject: ProjectView) => {
    setProject(nextProject);
    setErrorState((current) => reconcileSyncedError(current, nextProject));
  }, []);

  useEffect(() => {
    api<ProvidersResponse>("/api/ai/providers")
      .then((data) => setProviders(data.providers))
      .catch(() => undefined);
  }, []);

  // Stops a slow poll response from overwriting the result of an operation started from this page.
  const [gate] = useState(() => new ResponseGate());
  const track = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      gate.beginOperation();
      try {
        return await operation();
      } finally {
        gate.endOperation();
      }
    },
    [gate],
  );

  const run = useCallback(
    async (kind: Exclude<Busy, null>, url: string, method: string, body?: unknown) => {
      gate.beginOperation();
      setBusy(kind);
      setErrorState(null);
      try {
        const data = await api<{ project: ProjectView }>(url, {
          method,
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        setProject(data.project);
        setErrorState(reconcileSyncedError(null, data.project));
        return true;
      } catch (e) {
        setErrorState({ message: (e as Error).message, source: "request" });
        return false;
      } finally {
        gate.endOperation();
        setBusy(null);
      }
    },
    [gate],
  );

  const base = `/api/projects/${project.id}`;
  const teamActive = Boolean(project.workflow && ["queued", "running"].includes(project.workflow.status));
  const disabled = busy !== null || teamActive;

  // ---------------------------------------------------------------- navigation
  const go = useCallback((id: SectionId) => {
    setSection(id);
    try {
      window.history.replaceState(null, "", `#${id}`);
    } catch {
      // ignore: the hash is only a convenience
    }
  }, []);

  // A #section in the address opens that section (read after mount to keep hydration identical).
  useEffect(() => {
    const hash = window.location.hash.slice(1) as SectionId;
    if (SECTION_IDS.includes(hash)) setSection(hash);
  }, []);

  /** Runs an action and, on success, moves to the section where its result is shown. */
  const runThen = useCallback(
    async (target: SectionId | null, ...args: Parameters<typeof run>) => {
      const ok = await run(...args);
      if (ok && target) go(target);
      return ok;
    },
    [run, go],
  );

  // ---------------------------------------------------------------- automatic build repair
  // After a failed build the page repairs it by itself, up to project.autoFix.max rounds in a row.
  // Nothing starts before the saved preference has been read (see useAutoFixPreference).
  const {
    preference: autoFixPreference,
    loaded: autoFixLoaded,
    setPreference: setAutoFixPreference,
  } = useAutoFixPreference();
  const autoFixedBuild = useRef<string | null>(null);

  useEffect(() => {
    const build = project.build;
    const session = safeStorage("session");
    const start = shouldAutoFix({
      preference: autoFixPreference,
      busy: busy !== null,
      projectStatus: project.status,
      build: build
        ? {
            id: build.id,
            conclusion: build.conclusion,
            createdAt: build.createdAt,
          }
        : null,
      used: project.autoFix.used,
      max: project.autoFix.max,
      alreadyTriggeredFor: autoFixedBuild.current ?? readTriggeredBuild(session),
      now: Date.now(),
    });
    if (!start || !build) return;
    // Mark first: a re-render, a second tab or StrictMode must never start a second repair for this build.
    autoFixedBuild.current = build.id;
    writeTriggeredBuild(session, build.id);
    void run("fix", `${base}/fix`, "POST", { provider, auto: true });
  }, [autoFixPreference, busy, project.build, project.status, project.autoFix, base, provider, run]);

  // ---------------------------------------------------------------- following long-running work
  // One interval for builds, Vercel provisioning/deployment and VPS installs; cleared on terminal states.
  useProjectSync(project, base, applySyncedProject, gate);

  // ---------------------------------------------------------------- derived view
  const facts = workspaceFacts(project);
  const sections = useMemo(() => workspaceSections(project, disabled), [project, disabled]);
  const next = nextAction(project, githubConnected);
  const busyMessage = busy ? BUSY_MESSAGES[busy] : null;
  const primary = useMemo(
    () => workspacePrimaryState(project, githubConnected, busyMessage, errorState),
    [project, githubConnected, busyMessage, errorState],
  );
  // The live preview disappears when the site is no longer deployed.
  const activeSection: SectionId = section === "preview" && !facts.previewUrl ? "overview" : section;
  const activeProvider = providers.find((item) => item.id === provider);
  const providerItems = useMemo(
    () =>
      providers.length === 0
        ? [{ value: provider, label: "در حال بارگذاری…" }]
        : providers.map((item) => ({
            value: item.id,
            label: `${item.label} — ${item.model}${!item.available ? " (غیرفعال)" : ""}`,
            disabled: !item.available,
          })),
    [providers, provider],
  );

  const handleResumeWorkflow = useCallback(() => {
    const kind = project.workflow?.kind ?? "spec";
    void run(kind, `${base}/workflow`, "POST", {});
  }, [project.workflow?.kind, run, base]);

  const handlePrimaryAction = useCallback(() => {
    if (primary.actionKind === "resume-workflow") {
      handleResumeWorkflow();
      return;
    }
    go(primary.targetSection);
    document.getElementById("workspace-content")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [primary.actionKind, primary.targetSection, handleResumeWorkflow, go]);

  const journeySteps = useMemo<JourneyStepItem[]>(() => {
    const mapState = (id: SectionId): JourneyStepItem["state"] => {
      const s = sections.find((item) => item.id === id);
      if (!s) return "upcoming";
      if (s.state === "done") return "done";
      if (s.state === "error") return "error";
      if (s.state === "running" || s.state === "current" || s.id === activeSection) return "active";
      return "upcoming";
    };
    return [
      { id: "requirements", label: "۱. نقشهٔ محصول", icon: "file", state: mapState("requirements") },
      { id: "code", label: "۲. ساخت هوشمند", icon: "sparkles", state: mapState("code"), disabled: !facts.specApproved },
      { id: "build", label: "۳. خروجی و APK", icon: "hammer", state: mapState("build"), disabled: !facts.hasCode },
      { id: "deploy", label: "۴. انتشار آنلاین", icon: "globe", state: mapState("deploy"), disabled: !facts.hasCode },
    ];
  }, [sections, activeSection, facts.specApproved, facts.hasCode]);

  return (
    <div className="flex flex-col gap-5" data-glisse-refraction="off">
      {/* Clean Project Header — technical model/provider controls tucked into collapsible Advanced pill */}
      <div className="workspace-project-bar flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <nav aria-label="مسیر صفحه" className="mb-1.5 flex items-center gap-1.5 text-xs text-muted">
            <Link href="/dashboard" className="touch-target inline-flex items-center hover:text-fg">
              پروژه‌ها
            </Link>
            <Icon name="chevron-left" size={13} />
            <span aria-current="page" className="truncate text-fg-2">
              {project.name}
            </span>
          </nav>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="page-title truncate">{project.name}</h1>
            <StatusBadge status={project.status} />
            <span className="badge">
              <Icon name={facts.isWebsite ? "globe" : "smartphone"} size={13} />
              {facts.isWebsite ? "وب‌سایت" : "اپ Android"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            aria-expanded={showAdvancedEngine}
            onClick={() => setShowAdvancedEngine((prev) => !prev)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-xs font-bold transition ${
              showAdvancedEngine
                ? "border-primary bg-primary-soft text-primary-soft-fg"
                : "border-line bg-surface-2 text-fg-2 hover:border-primary-line hover:text-fg"
            }`}
          >
            <span className="ai-pulse-ring size-2 rounded-full bg-success" aria-hidden="true" />
            <span>موتور هوشمند · خودکار</span>
            <Icon name="chevron-down" size={14} className={`transition-transform ${showAdvancedEngine ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {/* Collapsible Advanced Engine & Model Drawer (zero clutter by default) */}
      {showAdvancedEngine && (
        <section
          aria-label="تنظیمات پیشرفته موتور هوش مصنوعی"
          className="flex flex-col gap-4 rounded-2xl border border-primary-line/70 bg-surface p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-extrabold text-fg">
                <Icon name="sparkles" size={14} className="text-primary" />
                <span>تنظیمات پیشرفتهٔ موتور هوش مصنوعی</span>
              </div>
              <p className="text-xs leading-6 text-muted">
                در حالت پیش‌فرض، سریع‌ترین و به‌صرفه‌ترین مدل برای هر مرحله به‌صورت خودکار انتخاب می‌شود (اسکلت پایه بدون مصرف توکن ساخته می‌شود).
              </p>
            </div>
            <div className="flex w-full flex-col gap-1 sm:w-72">
              <label htmlFor="workspace-ai-provider" className="text-[11px] font-semibold text-muted">
                ارائه‌دهندهٔ ترجیحی
              </label>
              <Select
                id="workspace-ai-provider"
                size="md"
                items={providerItems}
                value={provider}
                onValueChange={(value) => {
                  if (isAiProviderId(value)) setProvider(value);
                }}
                className="w-full"
              />
              {activeProvider && !activeProvider.available && (
                <span className="text-xs text-warning-fg">
                  این مدل در دسترس نیست؛ در صفحهٔ اتصال‌ها کلید آن را وارد کنید.
                </span>
              )}
            </div>
          </div>
          <AgentModelPreferences needsBackend={project.spec?.needsBackend ?? project.needsCloud ?? false} />
        </section>
      )}

      {/* Current state, visual 4-step journey, single primary next action, and compact cost summary */}
      <SpotlightCard
        as="section"
        ariaLabel="وضعیت فعلی و اقدام بعدی"
        beam={primary.running}
        className="overflow-hidden shadow-xs"
      >
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="eyebrow">{primary.eyebrow}</span>
              <span className={`${TONE_BADGE[primary.tone]} badge-dot`} role="status">
                {primary.running && <Spinner size="sm" aria-hidden="true" />}
                {primary.statusText}
              </span>
              {primary.settlementPending && (
                <span className="badge badge-warning">
                  {project.cost.heldCalls.toLocaleString("fa-IR")} درخواست در حال تسویه
                </span>
              )}
              {primary.verificationPending && !primary.running && (
                <span className="badge badge-warning">بازبینی در انتظار تأیید</span>
              )}
            </div>
            <h2 className="text-base font-extrabold text-fg sm:text-lg">{primary.title}</h2>
            <p className="text-xs leading-6 text-muted sm:text-sm">{primary.description}</p>
            <div className="pt-1">
              <StepJourneyStrip
                steps={journeySteps}
                onSelect={(id) => {
                  if (SECTION_IDS.includes(id as SectionId)) go(id as SectionId);
                }}
              />
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="filled"
              size="lg"
              loading={primary.actionLoading}
              disabled={primary.actionKind === "resume-workflow" && disabled}
              onClick={handlePrimaryAction}
              icon={
                primary.actionKind === "resume-workflow" ? (
                  <Icon name="refresh" size={16} />
                ) : (
                  <Icon name="arrow-left" size={16} />
                )
              }
              className="btn-magic min-h-11 w-full justify-center text-sm font-bold sm:w-auto"
            >
              {primary.actionLabel}
            </Button>
          </div>
        </div>

        {primary.errorSummary && (
          <div role="alert" className="mx-4 mb-4 flex items-start gap-3 rounded-xl border border-danger-line bg-danger-soft px-3.5 py-3 text-danger-fg sm:mx-5">
            <Icon name="alert-circle" className="mt-0.5 shrink-0" size={17} />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-bold sm:text-sm">
                {primary.failedStageLabel
                  ? `علت توقف در مرحلهٔ ${primary.failedStageLabel}`
                  : "علت خطا و راه‌حل پیشنهادی"}
              </div>
              <p dir="auto" className="text-xs leading-6 break-words">
                {primary.errorSummary}
              </p>
              {primary.errorSolution && (
                <p className="text-[11px] leading-5 opacity-90">{primary.errorSolution}</p>
              )}
            </div>
            {error && (
              <button
                type="button"
                className="btn-ghost btn-sm !min-h-8 !px-1.5 !text-danger-fg"
                onClick={() => setErrorState(null)}
                aria-label="بستن پیام خطا"
              >
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-line bg-surface-2/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="shrink-0 text-xs font-semibold text-muted">
              پیشرفت: {primary.completedSteps.toLocaleString("fa-IR")} از {primary.totalSteps.toLocaleString("fa-IR")}
            </span>
            <Progress
              value={primary.completedSteps}
              max={Math.max(1, primary.totalSteps)}
              aria-label="پیشرفت مراحل پروژه"
              className="flex-1"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted" aria-label="خلاصه هزینه مصرف">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-fg-2">
              <Icon name="credit-card" size={13} className="text-primary" />
              {project.cost.pricedCalls > 0
                ? `${project.cost.estimatedToman.toLocaleString("fa-IR")} تومان (تخمینی)`
                : "بدون مصرف ثبت‌شده"}
            </span>
            {project.cost.unpricedCalls > 0 && (
              <span className="text-[11px] text-warning-fg">
                {project.cost.unpricedCalls.toLocaleString("fa-IR")} مورد بدون نرخ
              </span>
            )}
          </div>
        </div>
      </SpotlightCard>

      <WorkspaceNav variant="tabs" sections={sections} active={activeSection} onSelect={go} />

      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        {/* Side rail: section navigation and the assistant (stacks under the content on small screens). */}
        <div className="order-2 flex min-w-0 flex-col gap-5 lg:sticky lg:top-20 lg:order-none lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pb-2 scroll-thin">
          <div className="hidden lg:block">
            <WorkspaceNav variant="sidebar" sections={sections} active={activeSection} onSelect={go} />
          </div>
          <ActivityPanel
            project={project}
            busyMessage={busy ? BUSY_MESSAGES[busy] : null}
            next={next}
            activeSection={activeSection}
            onNavigate={go}
            canEdit={facts.hasCode}
            editDisabled={disabled}
            onEdit={(instruction) =>
              runThen("code", "edit", `${base}/edit`, "POST", {
                instruction,
                provider,
              })
            }
          />
        </div>

        <main id="workspace-content" className="order-1 flex min-w-0 flex-col gap-5 lg:order-none">
          {/* On small screens the assistant rail sits below the content, so the running operation is repeated here. */}
          {busy && (
            <div role="status" className="alert alert-brand lg:hidden">
              <span className="spinner mt-1" aria-hidden="true" />
              <span>{BUSY_MESSAGES[busy]}</span>
            </div>
          )}

          {error && !busy && !primary.errorSummary && (
            <div role="alert" className="alert alert-danger">
              <Icon name="alert-circle" className="mt-1" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">عملیات انجام نشد</div>
                {/* Provider and API errors are often English JSON: let the text pick its own direction. */}
                <p dir="auto" className="mt-1 max-h-40 overflow-auto text-xs leading-6 break-words whitespace-pre-wrap">
                  {friendlyError(error)}
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost btn-sm !min-h-7 !px-1.5 !text-danger-fg"
                onClick={() => setErrorState(null)}
                aria-label="بستن پیام خطا"
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          )}

          <AgentTeamPanel
            workflow={project.workflow}
            base={base}
            cost={project.cost}
            needsBackend={project.spec?.needsBackend ?? project.needsCloud ?? false}
            onResume={handleResumeWorkflow}
          />

          {estimate && <CostEstimate key={`${estimate.kind}-${provider}`} kind={estimate.kind} textLength={project.idea.length} screens={project.spec?.screens.length ?? 1} needsBackend={project.spec?.needsBackend ?? project.needsCloud ?? false} attachments={project.attachments.length} provider={activeProvider?.label ?? provider} model={activeProvider?.model} disabled={disabled} onCancel={() => setEstimate(null)} onConfirm={() => {
            const selected = estimate;
            setEstimate(null);
            void run(selected.kind, `${base}/${selected.kind === "spec" ? "spec" : "generate"}`, "POST", selected.kind === "spec" ? { feedback: selected.feedback, provider } : { provider });
          }} />}

          <div hidden={activeSection !== "overview"}>
            <OverviewSection project={project} sections={sections} next={next} onNavigate={go} />
            <VisualStudio base={base} canCreate={!project.generation} />
          </div>

          {activeSection === "requirements" && (
            <RequirementsSection
              spec={project.spec}
              productKind={project.kind}
              approved={facts.specApproved}
              disabled={disabled}
              onGenerate={(feedback) => setEstimate({ kind: "spec", feedback })}
              onApprove={(spec) => runThen("code", "approve", `${base}/spec`, "PUT", spec ? { spec } : {})}
            />
          )}

          {activeSection === "code" &&
            (facts.specApproved ? (
              <CodeSection
                project={project}
                base={base}
                disabled={disabled}
                providerLabel={activeProvider?.label ?? provider}
                onGenerate={() => void run("code", `${base}/generate`, "POST", { provider })}
                onEdit={(instruction, target) =>
                  run("edit", `${base}/edit`, "POST", {
                    instruction,
                    provider,
                    ...(target ? { target } : {}),
                  })
                }
                onApplyModules={(modules, applyWithAi) =>
                  run("modules", `${base}/modules`, "POST", {
                    modules,
                    applyWithAi,
                    provider,
                  })
                }
                onPublishManaged={(subdomain) =>
                  run("publish", `${base}/publish`, "POST", subdomain ? { subdomain } : {})
                }
                onUnpublishManaged={() => run("publish", `${base}/publish`, "DELETE")}
                onToggleShowcase={(input) => run("publish", `${base}/publish`, "PATCH", input)}
                onStartCloudApk={() => run("cloudApk", `${base}/cloud-apk`, "POST")}
                onRestoreGeneration={(generationId) =>
                  run("restore", `${base}/generations/${generationId}/restore`, "POST")
                }
                onEditRequirements={() => go("requirements")}
                onContinue={() => go("build")}
              />
            ) : (
              <LockedSection
                message="ابتدا نیازمندی‌ها را تأیید کنید؛ کد بر اساس آن‌ها ساخته می‌شود."
                onGo={() => go("requirements")}
                action="رفتن به نیازمندی‌ها"
              />
            ))}

          {activeSection === "preview" && facts.previewUrl && <PreviewSection url={facts.previewUrl} />}

          {activeSection === "build" &&
            (facts.hasCode ? (
              <BuildSection
                project={project}
                githubConnected={githubConnected}
                disabled={disabled}
                onStartCloudApk={() => run("cloudApk", `${base}/cloud-apk`, "POST")}
                onPush={() => run("github", `${base}/github`, "POST")}
                onRebuild={() => run("rebuild", `${base}/build`, "POST")}
                onFix={() => run("fix", `${base}/fix`, "POST", { provider })}
                autoFix={{
                  loaded: autoFixLoaded,
                  enabled: autoFixPreference !== "off",
                  used: project.autoFix.used,
                  max: project.autoFix.max,
                  onChange: (value) => setAutoFixPreference(value ? "on" : "off"),
                }}
              />
            ) : (
              <LockedSection
                message="ابتدا کد پروژه را تولید کنید."
                onGo={() => go("code")}
                action="رفتن به کد پروژه"
              />
            ))}

          {activeSection === "deploy" && (
            <div className="flex flex-col gap-5">
              {facts.hasCode && project.template !== "expo" && (
                <>
                  <InstantPublishCard
                    project={project}
                    disabled={disabled}
                    onPublish={(subdomain) =>
                      run("publish", `${base}/publish`, "POST", subdomain ? { subdomain } : {})
                    }
                    onUnpublish={() => run("publish", `${base}/publish`, "DELETE")}
                    onToggleShowcase={(input) => run("publish", `${base}/publish`, "PATCH", input)}
                  />
                  <CustomDomainCard
                    project={project}
                    disabled={disabled}
                    onProjectUpdate={applySyncedProject}
                  />
                </>
              )}

              {facts.hasCode && <ProjectAnalyticsCard project={project} />}

              {project.hosting === "none" ? (
                facts.hasCode ? (
                  <LocalDeploySection />
                ) : (
                  <LockedSection
                    message="ابتدا کد پروژه را تولید کنید."
                    onGo={() => go("code")}
                    action="رفتن به کد پروژه"
                  />
                )
              ) : !project.repo ? (
                <LockedSection
                  message="برای استقرار اختصاصی روی Vercel یا VPS شخصی، ابتدا کد را به GitHub بفرستید (یا از انتشار فوری ساب‌دامین رایگان بالا استفاده کنید)."
                  onGo={() => go("build")}
                  action="رفتن به GitHub و Build"
                />
              ) : project.hosting === "vercel" ? (
                <CloudDeploySection
                  project={project}
                  disabled={disabled}
                  onProvision={() => run("cloud", `${base}/cloud`, "POST")}
                />
              ) : (
                <VpsDeploySection
                  project={project}
                  disabled={disabled}
                  onChange={applySyncedProject}
                  onError={setRequestError}
                  onFix={() => run("fix", `${base}/fix`, "POST", { provider })}
                  canFix={project.vps?.status === "error"}
                  track={track}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function LockedSection({ message, action, onGo }: { message: string; action: string; onGo: () => void }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">
        <Icon name="lock" />
      </span>
      <p className="max-w-md text-sm leading-7">{message}</p>
      <button type="button" className="btn-secondary mt-1" onClick={onGo}>
        {action}
      </button>
    </div>
  );
}
