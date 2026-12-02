import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { eq, inArray } from "drizzle-orm";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";

export type DB = BetterSQLite3Database<typeof schema>;

// Cache on globalThis so Next.js dev hot reloads reuse one connection.
const globalForDb = globalThis as unknown as { __db?: DB };

function createDb(): DB {
  const file = path.resolve(process.env.DATABASE_PATH ?? "./data/app.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.resolve("./drizzle") });

  // Background jobs live in this process. Any left pending/running belong to a
  // previous process and will never finish, so mark them failed (they can be re-run).
  db.update(schema.runs)
    .set({ status: "error", error: "Interrupted (server restarted)" })
    .where(inArray(schema.runs.status, ["pending", "running"]))
    .run();
  // Same for corpus builds and page fetches.
  db.update(schema.projects)
    .set({ corpusStatus: "error", corpusError: "Interrupted (server restarted)" })
    .where(inArray(schema.projects.corpusStatus, ["discovering", "fetching"]))
    .run();
  db.update(schema.projects)
    .set({ claimsStatus: "error", claimsError: "Interrupted (server restarted)" })
    .where(eq(schema.projects.claimsStatus, "running"))
    .run();
  db.update(schema.projects)
    .set({ checkStatus: "error", checkError: "Interrupted (server restarted)" })
    .where(eq(schema.projects.checkStatus, "running"))
    .run();
  db.update(schema.pages)
    .set({ status: "error", error: "Interrupted (server restarted)" })
    .where(inArray(schema.pages.status, ["pending", "fetching"]))
    .run();
  return db;
}

export function getDb(): DB {
  globalForDb.__db ??= createDb();
  return globalForDb.__db;
}
