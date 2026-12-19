// Node 24 built-in node:sqlite adapter (isolated from Cloudflare Worker entry!)
import { DatabaseSync } from "node:sqlite";
import type { DbAdapter, DbRunResult, DbStatement } from "./adapter.js";

export function createNodeSqliteAdapter(dbPath: string): { adapter: DbAdapter; raw: DatabaseSync } {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = OFF;");

  const adapter: DbAdapter = {
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      return stmt.all(...(params as any[])) as unknown as T[];
    },
    async first<T>(sql: string, params: unknown[] = []): Promise<T | null> {
      const stmt = db.prepare(sql);
      const row = stmt.get(...(params as any[]));
      return (row ?? null) as unknown as T | null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<DbRunResult> {
      const stmt = db.prepare(sql);
      const info = stmt.run(...(params as any[]));
      return {
        changes: Number(info.changes ?? 0),
        lastInsertRowid: Number(info.lastInsertRowid ?? 0),
      };
    },
    async batch(stmts: DbStatement[]): Promise<void> {
      db.exec("BEGIN");
      try {
        for (const s of stmts) {
          db.prepare(s.sql).run(...((s.params ?? []) as any[]));
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    async execSchema(sql: string): Promise<void> {
      db.exec(sql);
    },
  };

  return { adapter, raw: db };
}
