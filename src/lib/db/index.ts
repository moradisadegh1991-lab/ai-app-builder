import { neon } from "@neondatabase/serverless";
import type { SQL } from "drizzle-orm";
import { drizzle as drizzleNeon, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

export type Database = NeonHttpDatabase<typeof schema>;

export interface SqlExecutor {
  execute: (query: SQL) => Promise<unknown>;
}

let instance: Database | undefined;

/**
 * Lazily created so builds and tests do not need DATABASE_URL.
 * Neon is reached over its HTTP driver (ideal for serverless on Vercel); any
 * other PostgreSQL — e.g. the platform self-hosted on a VPS — over TCP.
 */
export function db(): Database {
  if (!instance) {
    const url = env.databaseUrl();
    if (new URL(url).hostname.endsWith(".neon.tech")) {
      instance = drizzleNeon(neon(url), { schema });
    } else {
      // Both drivers expose the same query builder; the code never relies on driver-specific results.
      instance = drizzlePostgres(postgres(url, { max: 10 }), { schema }) as unknown as Database;
    }
  }
  return instance;
}

/**
 * Runs a callback inside a real SQL transaction (`BEGIN ... COMMIT / ROLLBACK`)
 * on postgres-js (production VPS) and PGlite (automated tests).
 */
export async function withTransaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
  const database = db() as unknown as Database & {
    transaction?: <R>(cb: (tx: Database) => Promise<R>) => Promise<R>;
  };
  if (typeof database.transaction === "function") {
    return database.transaction((tx) => fn(tx as unknown as Database));
  }
  return fn(database);
}

/** Normalizes row arrays returned by postgres-js, PGlite, and Neon HTTP executors. */
export async function executeRows<T>(executor: SqlExecutor, query: SQL): Promise<T[]> {
  const result = await executor.execute(query);
  return (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as T[];
}

export { schema };
