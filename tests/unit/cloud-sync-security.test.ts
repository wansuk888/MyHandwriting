import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Cloud Sync security contract", () => {
  const migration = readFileSync(
    join(process.cwd(), "supabase/migrations/20261220000000_cloud_sync.sql"),
    "utf8",
  );
  const securityCheck = readFileSync(
    join(process.cwd(), "supabase/tests/cloud_sync_security.sql"),
    "utf8",
  );
  const browserSource = [
    readFileSync(join(process.cwd(), "src/modules/sync/supabase-client.ts"), "utf8"),
    readFileSync(join(process.cwd(), "src/modules/sync/sync-engine.ts"), "utf8"),
    readFileSync(join(process.cwd(), "src/components/settings/cloud-sync-settings.tsx"), "utf8"),
  ].join("\n");

  it("enables owner-bound RLS on all sync metadata tables", () => {
    for (const table of ["sync_projects", "sync_entities", "sync_operations"]) {
      const tablePattern = new RegExp("alter table public\\." + table + " enable row level security", "i");
      expect(migration).toMatch(tablePattern);
    }
    expect(migration).toMatch(/create policy "sync_projects_select_own"/i);
    expect(migration).toMatch(/create policy "sync_entities_insert_own"/i);
    expect(migration).toMatch(/create policy "sync_operations_update_own"/i);
    expect(migration.match(/\(select auth\.uid\(\)\) = owner_id/g)?.length ?? 0).toBeGreaterThanOrEqual(6);
    expect(migration).toMatch(/with check \([\s\S]*?\(select auth\.uid\(\)\) = owner_id/i);
  });

  it("uses a private bucket and owner-only object paths", () => {
    expect(migration).toMatch(/'myhandwriting-sync',[\s\S]*?false,[\s\S]*?application\/json/i);
    expect(migration).toMatch(/alter table storage\.objects enable row level security/i);
    expect(migration.match(/create policy "myhandwriting_sync_/g)?.length).toBe(4);
    expect(migration.match(/storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/g)?.length).toBeGreaterThanOrEqual(4);
    expect(securityCheck).toMatch(/v_bucket_public is distinct from false/i);
    expect(securityCheck).toMatch(/Expected four owner-scoped Storage object policies/i);
  });

  it("uses an invoker RPC and idempotency fingerprints", () => {
    expect(migration).toMatch(/security invoker/i);
    expect(migration).toMatch(/operation_fingerprint text not null/i);
    expect(migration).toMatch(/operation_fingerprint <>\s*md5/i);
    expect(migration).toMatch(/revoke all on function[\s\S]*?from public, anon/i);
    expect(securityCheck).toMatch(/not p\.prosecdef/i);
  });

  it("does not expose a service-role or secret key in browser Cloud Sync code", () => {
    expect(browserSource).not.toMatch(/service_role|SUPABASE_SERVICE_ROLE_KEY|sb_secret_/i);
    expect(browserSource).toMatch(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  });
});
