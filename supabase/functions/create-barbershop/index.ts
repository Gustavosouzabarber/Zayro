import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// create-barbershop — versão reconciliada com o paywall (Fase B, 2026-12-30).
//
// DIFERENÇA para a versão em produção inspecionada no painel:
// a versão antiga criava também uma linha em `subscriptions` com o plano
// 'pro' — ou seja, toda barbearia nova nascia com assinatura Pro sem pagar,
// o que anula o paywall. Esta versão NÃO cria assinatura nenhuma: a
// barbearia nasce sem acesso pago e o painel fica bloqueado até o webhook
// da Kiwify ativar a assinatura (ou o admin global liberar manualmente).
// Quem já comprou antes de se cadastrar é vinculado por
// claim_billing_entitlement() no primeiro acesso ao painel.
//
// Comportamento preservado (conforme inspeção + uso no app src/app/page.tsx):
// - exige JWT válido (publicar com verify_jwt = true, como hoje);
// - body { name, slug };
// - cria barbershops, shop_members (dono, role 'owner') e o barbeiro
//   inicial em barbers;
// - responde { shop: { id, name, slug } }, formato que o app já consome.
//
// SUPOSIÇÕES (código-fonte atual não está no repo; validar no painel antes
// de publicar — ver pacote da Fase B):
// - shop_members usa shop_id/user_id/role (confirmado pelo app);
// - barbers usa shop_id/name/active (colunas usadas pelo app);
// - barbershops aceita name/slug/email (colunas lidas pelo painel global);
// - slug é único em barbershops (link público /agendar/[slug]).
// Se alguma coluna diferir, o insert falha com erro claro e nada é criado
// pela metade: em falha parcial a barbearia recém-criada é removida.

const allowedOrigins = new Set([
  "https://zayro-web-production.up.railway.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const response = (body: unknown, status = 200, origin?: string | null) => {
  const headers = new Headers({ "Content-Type": "application/json", "Vary": "Origin" });
  if (origin && allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "apikey, authorization, content-type");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(body), { status, headers });
};

function serviceClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretMap = Deno.env.get("SUPABASE_SECRET_KEYS");
  const legacyKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serviceKey = secretMap ? JSON.parse(secretMap).default : legacyKey;
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) return response({ error: "Origin not allowed" }, 403);
    return response({ ok: true }, 200, origin);
  }
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return response({ error: "Origin not allowed" }, 403, origin);

  const admin = serviceClient();
  if (!admin) return response({ error: "Server configuration unavailable" }, 503, origin);

  // JWT obrigatório: o dono da barbearia é o usuário autenticado.
  const authorization = req.headers.get("authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return response({ error: "Unauthorized" }, 401, origin);
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return response({ error: "Unauthorized" }, 401, origin);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return response({ error: "Invalid payload" }, 400, origin);
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
  if (name.length < 2) return response({ error: "Informe o nome da barbearia." }, 400, origin);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 80) {
    return response({ error: "Identificador (slug) inválido." }, 400, origin);
  }

  const { data: shop, error: shopError } = await admin
    .from("barbershops")
    .insert({ name, slug, email: user.email ?? null })
    .select("id,name,slug")
    .single();
  if (shopError || !shop) {
    const conflict = shopError?.code === "23505";
    return response(
      { error: conflict ? "Este identificador já está em uso." : "Não foi possível criar a barbearia." },
      conflict ? 409 : 500,
      origin,
    );
  }

  const rollback = async () => {
    await admin.from("barbershops").delete().eq("id", shop.id);
  };

  const { error: memberError } = await admin
    .from("shop_members")
    .insert({ shop_id: shop.id, user_id: user.id, role: "owner" });
  if (memberError) {
    await rollback();
    return response({ error: "Não foi possível vincular o dono à barbearia." }, 500, origin);
  }

  const barberName =
    (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()) ||
    (user.email ? user.email.split("@")[0] : "Barbeiro");
  const { error: barberError } = await admin
    .from("barbers")
    .insert({ shop_id: shop.id, name: barberName, active: true });
  if (barberError) {
    await rollback();
    return response({ error: "Não foi possível criar o profissional inicial." }, 500, origin);
  }

  // Sem insert em subscriptions de propósito: acesso pago só via webhook
  // da Kiwify (billing_entitlements -> claim) ou liberação do admin global.
  return response({ shop: { id: shop.id, name: shop.name, slug: shop.slug } }, 201, origin);
});
