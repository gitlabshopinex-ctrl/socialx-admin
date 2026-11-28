import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

let database: ReturnType<typeof drizzle> | undefined;

function getHyperdriveConnectionString(): string | undefined {
  try {
    const env = getCloudflareContext().env as CloudflareEnv & {
      HYPERDRIVE?: { connectionString: string };
    };
    return env.HYPERDRIVE?.connectionString;
  } catch (error) {
    if (error instanceof Error && error.message.includes("initOpenNextCloudflareForDev")) {
      return undefined;
    }
    throw error;
  }
}

function getDatabase(): ReturnType<typeof drizzle> {
  if (database) return database;
  const databaseUrl = getHyperdriveConnectionString() ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  const pool =
    globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({
      connectionString: databaseUrl,
    });
  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pool;
  }
  database = drizzle(pool);
  return database;
}

export const db = new Proxy({} as ReturnType<typeof drizzle>, {
  get(_target, property) {
    const instance = getDatabase();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
