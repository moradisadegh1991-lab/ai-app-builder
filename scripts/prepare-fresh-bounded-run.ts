#!/usr/bin/env tsx
/**
 * Staging helper for inspecting or enqueueing a fresh, bounded Stage-2 ("code")
 * workflow run from a project's already-saved approved specification.
 *
 * Defaults to DRY-RUN (zero writes). Refuses to write against `ideaapp_live`
 * unless explicitly overridden, and NEVER modifies prior failed runs or held
 * usage_reservations.
 */
import { eq, sql } from "drizzle-orm";
import { db, schema } from "../src/lib/db";
import { parseRunOverrides, type RunOverrides } from "../src/lib/agents/contracts";
import { enqueueFreshCodeRun, IDEAYAR_BOUNDED_FLASH_OVERRIDES } from "../src/lib/workflows/queue";
import { queryRows } from "../src/lib/workflows/sql";

interface CliOptions {
  projectId: string;
  enqueue: boolean;
  allowLive: boolean;
  overrides: RunOverrides;
}

function parseArgs(argv: string[]): CliOptions {
  let projectId = "bb984a4f-c061-4f7f-a5c2-a3393533f0a9";
  let enqueue = false;
  let allowLive = false;
  let frontendModel = IDEAYAR_BOUNDED_FLASH_OVERRIDES.roleModels?.frontend ?? "Gemini-2.5-Flash";
  let capToman = IDEAYAR_BOUNDED_FLASH_OVERRIDES.runHardCapToman ?? 60_000;
  let maxCalls = IDEAYAR_BOUNDED_FLASH_OVERRIDES.maxGatewayCalls ?? 1;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--project" && argv[i + 1]) projectId = argv[++i]!;
    else if (arg === "--frontend-model" && argv[i + 1]) frontendModel = argv[++i]!;
    else if (arg === "--cap-toman" && argv[i + 1]) capToman = Number(argv[++i]!);
    else if (arg === "--max-calls" && argv[i + 1]) maxCalls = Number(argv[++i]!);
    else if (arg === "--enqueue") enqueue = true;
    else if (arg === "--allow-live") allowLive = true;
    else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: tsx scripts/prepare-fresh-bounded-run.ts [--project <uuid>] [--frontend-model Gemini-2.5-Flash] [--cap-toman 60000] [--max-calls 1] [--enqueue]",
      );
      process.exit(0);
    }
  }

  const overrides = parseRunOverrides({
    roleModels: { frontend: frontendModel },
    runHardCapToman: capToman,
    maxGatewayCalls: maxCalls,
    disableAutoRetry: true,
    disableAutoFallback: true,
  })!;

  return { projectId, enqueue, allowLive, overrides };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [dbMeta] = await queryRows<{ db_name: string }>(sql`select current_database() as db_name`);
  const dbName = dbMeta?.db_name ?? "unknown";

  const [project] = await db().select().from(schema.projects).where(eq(schema.projects.id, opts.projectId));
  if (!project) throw new Error(`Project not found: ${opts.projectId}`);

  const [user] = await db().select().from(schema.users).where(eq(schema.users.id, project.userId));
  if (!user) throw new Error(`Owner not found for project: ${opts.projectId}`);

  const heldRows = await queryRows<{ id: string; run_id: string | null; reserved_toman: string | null; state: string }>(
    sql`select id, run_id, reserved_toman, state from usage_reservations where project_id = ${project.id}::uuid and state = 'held' order by created_at desc`,
  );

  const plan = {
    mode: opts.enqueue ? "enqueue" : "dry-run",
    database: dbName,
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      status: project.status,
      specApprovedAt: project.specApprovedAt?.toISOString() ?? null,
      screens: project.spec?.screens.length ?? 0,
      modules: project.spec?.businessModules?.length ?? 0,
      needsBackend: project.spec?.needsBackend ?? null,
    },
    untouchedHeldReservations: heldRows.map((row) => ({
      id: row.id,
      runId: row.run_id,
      reservedToman: row.reserved_toman ? Number(row.reserved_toman) : null,
      state: row.state,
    })),
    freshRunInput: {
      kind: "code" as const,
      provider: project.aiProvider,
      runOverrides: opts.overrides,
    },
  };

  if (!opts.enqueue) {
    console.log(JSON.stringify(plan, null, 2));
    process.exit(0);
  }

  if (dbName === "ideaapp_live" && !opts.allowLive) {
    throw new Error("Refusing to enqueue into ideaapp_live without --allow-live.");
  }

  const runId = await enqueueFreshCodeRun(user, project, {
    runOverrides: opts.overrides,
  });
  console.log(JSON.stringify({ ...plan, enqueuedRunId: runId }, null, 2));
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
