import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  handleKiwifyWebhook,
  type EntitlementUpsert,
  type KiwifyStore,
  type NormalizedKiwifyEvent,
  type PlanCandidate,
} from "../_shared/kiwify.ts";

// Webhook da Kiwify -> assinatura do ZAYRO.
//
// Variáveis de ambiente da função (Supabase > Edge Functions > Secrets):
// - KIWIFY_WEBHOOK_SECRET (obrigatória): nome que JÁ existe em produção
//   (verificado no painel em 2026-12-30). É o token cadastrado no webhook
//   da Kiwify (Apps > Webhooks) e a chave do HMAC-SHA1 de ?signature=.
// - KIWIFY_WEBHOOK_TOKEN (compatibilidade): aceito como alternativa se
//   SECRET não estiver definido; não é necessário criar os dois.
// - KIWIFY_WEBHOOK_SECRET_PREVIOUS / KIWIFY_WEBHOOK_TOKEN_PREVIOUS
//   (opcional): token antigo durante a troca, para não perder reenvios.
// - SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (ou SUPABASE_SECRET_KEYS):
//   injetadas pelo Supabase; nunca colocar no código nem no navegador.
//
// A função precisa ser publicada SEM verificação de JWT
// (verify_jwt = false), porque quem chama é a Kiwify, sem sessão Supabase.
// A autenticação é a assinatura HMAC validada no núcleo (_shared/kiwify.ts).

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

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

// deno-lint-ignore no-explicit-any
function supabaseStore(admin: any): KiwifyStore {
  return {
    async claimEvent(event: NormalizedKiwifyEvent, payload: unknown) {
      const { data: existing, error: readError } = await admin
        .from("billing_events")
        .select("id,status")
        .eq("idempotency_key", event.idempotencyKey)
        .maybeSingle();
      if (readError) throw readError;
      if (existing && existing.status !== "failed") return "duplicate";

      if (existing) {
        // Reenvio após falha nossa: tenta de novo.
        const { error } = await admin
          .from("billing_events")
          .update({ status: "received", error: null, payload })
          .eq("id", existing.id);
        if (error) throw error;
        return "new";
      }

      const { error } = await admin.from("billing_events").insert({
        provider: "kiwify",
        idempotency_key: event.idempotencyKey,
        event_type: event.eventType,
        order_id: event.orderId,
        provider_subscription_id: event.providerSubscriptionId,
        customer_email: event.customerEmail,
        status: "received",
        payload,
      });
      if (error) {
        // Corrida entre duas entregas simultâneas: a chave única decide.
        if (error.code === "23505") return "duplicate";
        throw error;
      }
      return "new";
    },

    async markEvent(idempotencyKey, status, errorMessage) {
      const { error } = await admin
        .from("billing_events")
        .update({
          status,
          error: errorMessage ?? null,
          processed_at: new Date().toISOString(),
        })
        .eq("idempotency_key", idempotencyKey);
      if (error) throw error;
    },

    async listPlans(): Promise<PlanCandidate[]> {
      const { data, error } = await admin
        .from("plans")
        .select("id,code,price_monthly,kiwify_product_id,kiwify_plan_id,kiwify_checkout_url")
        .eq("is_active", true);
      if (error) throw error;
      // deno-lint-ignore no-explicit-any
      return (data ?? []).map((p: any) => ({
        id: p.id,
        code: p.code,
        priceMonthly: Number(p.price_monthly),
        kiwifyProductId: p.kiwify_product_id,
        kiwifyPlanId: p.kiwify_plan_id,
        kiwifyCheckoutUrl: p.kiwify_checkout_url,
      }));
    },

    async backfillPlanIdentifiers(planId, ids) {
      const patch: Record<string, string> = {};
      if (ids.kiwifyProductId) patch.kiwify_product_id = ids.kiwifyProductId;
      if (ids.kiwifyPlanId) patch.kiwify_plan_id = ids.kiwifyPlanId;
      if (Object.keys(patch).length === 0) return;
      // Só preenche o que está vazio; nunca sobrescreve mapeamento verificado.
      let query = admin.from("plans").update(patch).eq("id", planId);
      if (patch.kiwify_product_id) query = query.is("kiwify_product_id", null);
      if (patch.kiwify_plan_id) query = query.is("kiwify_plan_id", null);
      const { error } = await query;
      // Conflito de unicidade aqui não pode derrubar a liberação do acesso.
      if (error && error.code !== "23505") throw error;
    },

    async upsertEntitlement(data: EntitlementUpsert) {
      const { data: entitlement, error } = await admin
        .from("billing_entitlements")
        .upsert(
          {
            provider: "kiwify",
            provider_subscription_id: data.providerSubscriptionId,
            customer_email: data.customerEmail,
            customer_name: data.customerName,
            plan_id: data.planId,
            status: data.status,
            current_period_end: data.currentPeriodEnd,
            cancel_at_period_end: data.cancelAtPeriodEnd,
            last_order_id: data.lastOrderId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "provider,provider_subscription_id" },
        )
        .select("id,barbershop_id")
        .single();
      if (error) throw error;

      if (!entitlement.barbershop_id) return { linkedToShop: false };

      // Já vinculado: espelha em subscriptions para o paywall enxergar.
      const { error: subError } = await admin.from("subscriptions").upsert(
        {
          barbershop_id: entitlement.barbershop_id,
          plan_id: data.planId,
          status: data.status,
          provider: "kiwify",
          provider_subscription_id: data.providerSubscriptionId,
          provider_customer_email: data.customerEmail,
          current_period_end: data.currentPeriodEnd,
          cancel_at_period_end: data.cancelAtPeriodEnd,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "provider,provider_subscription_id" },
      );
      if (subError) throw subError;
      return { linkedToShop: true };
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const tokens = [
    Deno.env.get("KIWIFY_WEBHOOK_SECRET") ?? Deno.env.get("KIWIFY_WEBHOOK_TOKEN"),
    Deno.env.get("KIWIFY_WEBHOOK_SECRET_PREVIOUS") ??
      Deno.env.get("KIWIFY_WEBHOOK_TOKEN_PREVIOUS"),
  ];
  if (!tokens[0]) {
    console.error("kiwify-webhook: KIWIFY_WEBHOOK_SECRET não configurado");
    return json({ error: "Server configuration unavailable" }, 503);
  }

  const admin = serviceClient();
  if (!admin) return json({ error: "Server configuration unavailable" }, 503);

  const rawBody = await req.text();
  if (rawBody.length > 200_000) return json({ error: "Payload too large" }, 413);

  const signature = new URL(req.url).searchParams.get("signature");
  const result = await handleKiwifyWebhook({
    rawBody,
    signature,
    tokens,
    store: supabaseStore(admin),
  });
  return json(result.body, result.status);
});
