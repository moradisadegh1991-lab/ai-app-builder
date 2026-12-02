import { desc, eq, inArray } from "drizzle-orm";
import { AGENT_LABELS, AGENT_ROLES, roleProvider } from "@/lib/agents/contracts";
import { providerAvailability } from "@/lib/ai";
import { usageSummary } from "@/lib/billing/subscription";
import { db, schema } from "@/lib/db";
import { listIntegrations } from "@/lib/integrations/store";

export interface DeveloperProjectRow {
  id: string;
  name: string;
  slug: string;
  kind: schema.ProjectKind;
  template: schema.AppTemplate;
  hosting: schema.HostingTarget;
  status: schema.Project["status"];
  aiProvider: string;
  githubRepo: string | null;
  githubUrl: string | null;
  buildStatus: string | null;
  buildConclusion: string | null;
  deploymentUrl: string | null;
  deploymentStatus: string | null;
  updatedAt: string;
}

export interface DeveloperRunRow {
  id: string;
  projectId: string;
  projectName: string;
  kind: string;
  provider: string;
  status: string;
  attempts: number;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
  tasks: {
    id: string;
    role: string;
    label: string;
    status: string;
    model: string | null;
    error: string | null;
  }[];
  evaluationStatus: string | null;
}

export interface DeveloperOverview {
  generatedAt: string;
  usage: Awaited<ReturnType<typeof usageSummary>>;
  providers: Awaited<ReturnType<typeof providerAvailability>>;
  integrations: {
    provider: schema.IntegrationProvider;
    secretHint: string;
    updatedAt: string;
  }[];
  agentRouting: {
    role: string;
    label: string;
    defaultProvider: string;
  }[];
  stats: {
    totalProjects: number;
    websites: number;
    apps: number;
    pushedToGitHub: number;
    totalRuns: number;
    succeededRuns: number;
    failedRuns: number;
    byokCalls: number;
    platformCalls: number;
    totalTokensUsed: number;
  };
  projects: DeveloperProjectRow[];
  recentRuns: DeveloperRunRow[];
}

export async function loadDeveloperOverview(userId: string): Promise<DeveloperOverview> {
  const database = db();

  const [usage, providers, integrations, userProjects, userRuns, userUsage] = await Promise.all([
    usageSummary(userId),
    providerAvailability(userId),
    listIntegrations(userId),
    database
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.userId, userId))
      .orderBy(desc(schema.projects.updatedAt))
      .limit(50),
    database
      .select()
      .from(schema.workflowRuns)
      .where(eq(schema.workflowRuns.userId, userId))
      .orderBy(desc(schema.workflowRuns.createdAt))
      .limit(20),
    database
      .select({
        inputTokens: schema.usageRecords.inputTokens,
        outputTokens: schema.usageRecords.outputTokens,
        usedPlatformKey: schema.usageRecords.usedPlatformKey,
      })
      .from(schema.usageRecords)
      .where(eq(schema.usageRecords.userId, userId))
      .orderBy(desc(schema.usageRecords.createdAt))
      .limit(500),
  ]);

  const projectIds = userProjects.map((p) => p.id);
  const runIds = userRuns.map((r) => r.id);

  const [builds, deployments, vpsList, tasks, evals] = await Promise.all([
    projectIds.length
      ? database
          .select()
          .from(schema.buildJobs)
          .where(inArray(schema.buildJobs.projectId, projectIds))
          .orderBy(desc(schema.buildJobs.createdAt))
      : Promise.resolve([]),
    projectIds.length
      ? database
          .select()
          .from(schema.deployments)
          .where(inArray(schema.deployments.projectId, projectIds))
      : Promise.resolve([]),
    projectIds.length
      ? database
          .select()
          .from(schema.vpsAgents)
          .where(inArray(schema.vpsAgents.projectId, projectIds))
      : Promise.resolve([]),
    runIds.length
      ? database
          .select()
          .from(schema.agentTasks)
          .where(inArray(schema.agentTasks.runId, runIds))
          .orderBy(schema.agentTasks.createdAt)
      : Promise.resolve([]),
    runIds.length
      ? database
          .select()
          .from(schema.evaluations)
          .where(inArray(schema.evaluations.runId, runIds))
          .orderBy(desc(schema.evaluations.round))
      : Promise.resolve([]),
  ]);

  const latestBuildByProject = new Map<string, (typeof builds)[number]>();
  for (const b of builds) {
    if (!latestBuildByProject.has(b.projectId)) latestBuildByProject.set(b.projectId, b);
  }
  const deployByProject = new Map(deployments.map((d) => [d.projectId, d]));
  const vpsByProject = new Map(vpsList.map((v) => [v.projectId, v]));
  const projectNameMap = new Map(userProjects.map((p) => [p.id, p.name]));

  const tasksByRun = new Map<string, typeof tasks>();
  for (const t of tasks) {
    const list = tasksByRun.get(t.runId) ?? [];
    list.push(t);
    tasksByRun.set(t.runId, list);
  }
  const latestEvalByRun = new Map<string, string>();
  for (const e of evals) {
    if (!latestEvalByRun.has(e.runId)) latestEvalByRun.set(e.runId, e.status);
  }

  const projects: DeveloperProjectRow[] = userProjects.map((p) => {
    const b = latestBuildByProject.get(p.id);
    const d = deployByProject.get(p.id);
    const v = vpsByProject.get(p.id);
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      kind: p.kind,
      template: p.template,
      hosting: p.hosting,
      status: p.status,
      aiProvider: p.aiProvider,
      githubRepo: p.githubOwner && p.githubRepo ? `${p.githubOwner}/${p.githubRepo}` : null,
      githubUrl: p.githubOwner && p.githubRepo ? `https://github.com/${p.githubOwner}/${p.githubRepo}` : null,
      buildStatus: b?.status ?? null,
      buildConclusion: b?.conclusion ?? null,
      deploymentUrl: p.hosting === "vercel" ? (d?.url ?? null) : p.hosting === "vps" ? (v?.url ?? null) : null,
      deploymentStatus:
        p.hosting === "vercel" ? (d?.status ?? null) : p.hosting === "vps" ? (v?.status ?? null) : null,
      updatedAt: p.updatedAt.toISOString(),
    };
  });

  const recentRuns: DeveloperRunRow[] = userRuns.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    projectName: projectNameMap.get(r.projectId) ?? "پروژه",
    kind: r.input?.kind ?? "code",
    provider: r.input?.provider ?? "openai",
    status: r.status,
    attempts: r.attempts,
    error: r.error,
    createdAt: r.createdAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    tasks: (tasksByRun.get(r.id) ?? []).map((t) => ({
      id: t.id,
      role: t.role,
      label: AGENT_LABELS[t.role as keyof typeof AGENT_LABELS] ?? t.role,
      status: t.status,
      model: t.model,
      error: t.error,
    })),
    evaluationStatus: latestEvalByRun.get(r.id) ?? null,
  }));

  const defaultAi = providers.find((p) => p.available)?.id ?? "openai";
  const agentRouting = AGENT_ROLES.map((role) => ({
    role,
    label: AGENT_LABELS[role],
    defaultProvider: roleProvider(role, defaultAi),
  }));

  let byokCalls = 0;
  let platformCalls = 0;
  let totalTokensUsed = 0;
  for (const rec of userUsage) {
    if (rec.usedPlatformKey) platformCalls += 1;
    else byokCalls += 1;
    totalTokensUsed += rec.inputTokens + rec.outputTokens;
  }

  return {
    generatedAt: new Date().toISOString(),
    usage,
    providers,
    integrations: integrations.map((i) => ({
      provider: i.provider,
      secretHint: i.secretHint,
      updatedAt: i.updatedAt.toISOString(),
    })),
    agentRouting,
    stats: {
      totalProjects: projects.length,
      websites: projects.filter((p) => p.kind === "website").length,
      apps: projects.filter((p) => p.kind === "app").length,
      pushedToGitHub: projects.filter((p) => Boolean(p.githubRepo)).length,
      totalRuns: recentRuns.length,
      succeededRuns: recentRuns.filter((r) => r.status === "succeeded").length,
      failedRuns: recentRuns.filter((r) => r.status === "failed").length,
      byokCalls,
      platformCalls,
      totalTokensUsed,
    },
    projects,
    recentRuns,
  };
}
