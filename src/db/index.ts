import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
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
  return db;
}

export function getDb(): DB {
  globalForDb.__db ??= createDb();
  return globalForDb.__db;
}
