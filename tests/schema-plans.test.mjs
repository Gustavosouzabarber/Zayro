import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Regressão 2026-12-30: a migration 202612300001 falhou no Supabase real
// porque o código presumia em plans as colunas de limite de membros e de
// ativo com prefixo. No schema real plans tem `active` e NÃO tem coluna de
// limite de membros (inspeção do banco de produção). Este teste varre o
// código e impede a volta dos nomes errados.
const ROOTS = ["src", "supabase/functions", "supabase/migrations"];
const WRONG = ["max_" + "members", "is_" + "active"]; // montado p/ o teste não casar

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

test("nenhum arquivo usa colunas inexistentes de plans (schema real usa active)", () => {
  const offenders = ROOTS.flatMap(walk)
    .filter((path) => /\.(ts|tsx|sql|md)$/.test(path))
    .filter((path) => {
      const text = readFileSync(path, "utf8");
      return WRONG.some((wrong) => text.includes(wrong));
    });
  assert.deepEqual(offenders, []);
});

test("migration de billing usa colunas reais e atualiza preços/limites confirmados", () => {
  const sql = readFileSync(
    "supabase/migrations/202612300001_billing_paywall_kiwify.sql",
    "utf8",
  );
  assert.match(sql, /insert into public\.plans \(code, name, description, price_monthly, max_barbers, active, display_order, kiwify_checkout_url\)/);
  assert.match(sql, /update public\.plans set price_monthly = 49\.90, max_barbers = 1, active = true/);
  assert.match(sql, /update public\.plans set price_monthly = 99\.90, max_barbers = 5, active = true/);
  assert.match(sql, /update public\.plans set price_monthly = 179\.90, max_barbers = 15, active = true/);
});
