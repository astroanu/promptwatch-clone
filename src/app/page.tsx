import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export default function Home() {
  const { version } = getDb().get<{ version: string }>(sql`select sqlite_version() as version`);

  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">Mini Promptwatch</h1>
      <p className="text-sm text-gray-600">Database ready (SQLite {version}).</p>
    </div>
  );
}
