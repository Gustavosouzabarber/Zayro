import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Regressão 2026-12-30: aplicar a migration 202612300001 no Supabase real
// falhou porque o código presumia a coluna `barbershop_id`. No schema real
// a coluna da barbearia é `shop_id` em shop_members, subscriptions e nas
// demais tabelas (inspeção do banco de produção). Este teste varre o código
// e impede a volta do nome errado.
const ROOTS = ["src", "supabase/functions", "supabase/migrations"];
const WRONG = "barbershop" + "_id"; // montado p/ o próprio teste não casar

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

test("nenhum arquivo usa a coluna inexistente (schema real usa shop_id)", () => {
  const offenders = ROOTS.flatMap(walk)
    .filter((path) => /\.(ts|tsx|sql|md)$/.test(path))
    .filter((path) => readFileSync(path, "utf8").includes(WRONG));
  assert.deepEqual(offenders, []);
});

test("migration de billing usa shop_id em subscriptions e billing_entitlements", () => {
  const sql = readFileSync(
    "supabase/migrations/202612300001_billing_paywall_kiwify.sql",
    "utf8",
  );
  assert.match(sql, /on public\.subscriptions \(shop_id, status\)/);
  assert.match(sql, /shop_id uuid references public\.barbershops\(id\)/);
  assert.match(sql, /where s\.shop_id = p_shop_id/);
});
