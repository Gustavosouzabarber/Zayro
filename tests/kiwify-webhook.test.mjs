import { test } from "node:test";
import assert from "node:assert/strict";
import {
  handleKiwifyWebhook,
  hmacSha1Hex,
  matchPlan,
  normalizeKiwifyEvent,
  verifyKiwifySignature,
} from "../supabase/functions/_shared/kiwify.ts";

const TOKEN = "token-de-teste-local";
const NOW = new Date("2026-12-30T12:00:00.000Z");

const PLANS = [
  { id: "plan-start", code: "start", priceMonthly: 49.9, kiwifyProductId: null, kiwifyPlanId: null, kiwifyCheckoutUrl: "https://pay.kiwify.com.br/Vlouteb" },
  { id: "plan-pro", code: "pro", priceMonthly: 99.9, kiwifyProductId: null, kiwifyPlanId: null, kiwifyCheckoutUrl: "https://pay.kiwify.com.br/vbjvXPU" },
  { id: "plan-business", code: "business", priceMonthly: 179.9, kiwifyProductId: null, kiwifyPlanId: null, kiwifyCheckoutUrl: "https://pay.kiwify.com.br/akNJX6F" },
];

function approvedPayload(overrides = {}) {
  return {
    order_id: "order-1",
    order_status: "paid",
    webhook_event_type: "order_approved",
    checkout_link: "vbjvXPU",
    subscription_id: "sub-1",
    Customer: { full_name: "Barbeiro Teste", email: "Dono@Barbearia.com" },
    Product: { product_id: "prod-pro", product_name: "ZAYRO Pro" },
    Commissions: { charge_amount: 9990 },
    Subscription: {
      id: "sub-1",
      status: "active",
      next_payment: "2027-01-30T03:00:00.000Z",
      customer_access: { has_access: true, active_period: true, access_until: "2027-01-30T03:00:00.000Z" },
      plan: { id: "kiwify-plan-pro", name: "Pro mensal", frequency: "monthly", qty_charges: 0 },
    },
    ...overrides,
  };
}

function memoryStore() {
  const events = new Map();
  const entitlements = [];
  const backfills = [];
  return {
    events,
    entitlements,
    backfills,
    async claimEvent(event) {
      const existing = events.get(event.idempotencyKey);
      if (existing && existing.status !== "failed") return "duplicate";
      events.set(event.idempotencyKey, { status: "received" });
      return "new";
    },
    async markEvent(key, status, error) {
      events.set(key, { status, error });
    },
    async listPlans() {
      return PLANS;
    },
    async backfillPlanIdentifiers(planId, ids) {
      backfills.push({ planId, ids });
    },
    async upsertEntitlement(data) {
      entitlements.push(data);
      return { linkedToShop: false };
    },
  };
}

async function signed(payload, token = TOKEN) {
  const rawBody = JSON.stringify(payload);
  return { rawBody, signature: await hmacSha1Hex(rawBody, token) };
}

test("vetor de teste oficial da documentação Kiwify", async () => {
  const body = '{"order_id":"9b1c2d3e-0000-4000-8000-000000000001","order_status":"paid","webhook_event_type":"order_approved"}';
  const signature = await hmacSha1Hex(body, "kiwify-token-de-teste");
  assert.equal(signature, "bf18f352a4f981b91dfa3f6d8742a81080ab8c86");
  assert.equal(await verifyKiwifySignature(body, signature, ["kiwify-token-de-teste"]), true);
});

test("assinatura inválida é recusada com 401 e nada é gravado", async () => {
  const store = memoryStore();
  const { rawBody } = await signed(approvedPayload());
  const result = await handleKiwifyWebhook({
    rawBody,
    signature: "0".repeat(40),
    tokens: [TOKEN],
    store,
    now: NOW,
  });
  assert.equal(result.status, 401);
  assert.equal(store.entitlements.length, 0);
  assert.equal(store.events.size, 0);
});

test("sem token configurado nada é aceito", async () => {
  const store = memoryStore();
  const { rawBody, signature } = await signed(approvedPayload(), "qualquer-token");
  const result = await handleKiwifyWebhook({
    rawBody,
    signature,
    tokens: [undefined],
    store,
    now: NOW,
  });
  assert.equal(result.status, 401);
});

test("compra aprovada ativa o plano certo pelo checkout_link", async () => {
  const store = memoryStore();
  const { rawBody, signature } = await signed(approvedPayload());
  const result = await handleKiwifyWebhook({ rawBody, signature, tokens: [TOKEN], store, now: NOW });
  assert.equal(result.status, 200);
  assert.equal(result.body.plan, "pro");
  assert.equal(store.entitlements.length, 1);
  const entitlement = store.entitlements[0];
  assert.equal(entitlement.status, "active");
  assert.equal(entitlement.customerEmail, "dono@barbearia.com");
  assert.equal(entitlement.currentPeriodEnd, "2027-01-30T03:00:00.000Z");
  // Primeiro evento real preenche os IDs Kiwify do plano.
  assert.deepEqual(store.backfills, [
    { planId: "plan-pro", ids: { kiwifyProductId: null, kiwifyPlanId: "kiwify-plan-pro" } },
  ]);
});

test("evento repetido é idempotente (não duplica efeito)", async () => {
  const store = memoryStore();
  const { rawBody, signature } = await signed(approvedPayload());
  const first = await handleKiwifyWebhook({ rawBody, signature, tokens: [TOKEN], store, now: NOW });
  const second = await handleKiwifyWebhook({ rawBody, signature, tokens: [TOKEN], store, now: NOW });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(second.body.duplicate, true);
  assert.equal(store.entitlements.length, 1);
});

test("reembolso cancela com bloqueio imediato", async () => {
  const store = memoryStore();
  const payload = approvedPayload({
    order_id: "order-2",
    order_status: "refunded",
    webhook_event_type: "order_refunded",
  });
  const { rawBody, signature } = await signed(payload);
  const result = await handleKiwifyWebhook({ rawBody, signature, tokens: [TOKEN], store, now: NOW });
  assert.equal(result.status, 200);
  assert.equal(store.entitlements[0].status, "cancelled");
  assert.equal(store.entitlements[0].currentPeriodEnd, NOW.toISOString());
});

test("chargeback bloqueia na hora mesmo com customer_access ativo", async () => {
  const event = normalizeKiwifyEvent(
    approvedPayload({ order_status: "chargedback", webhook_event_type: "chargeback" }),
    NOW,
  );
  assert.equal(event.action, "cancel");
  assert.equal(event.currentPeriodEnd, NOW.toISOString());
});

test("cancelamento comum mantém acesso até o fim do período pago", () => {
  const event = normalizeKiwifyEvent(
    approvedPayload({
      webhook_event_type: "subscription_canceled",
      Subscription: {
        id: "sub-1",
        status: "canceled",
        next_payment: "2027-01-30T03:00:00.000Z",
        customer_access: { has_access: true, active_period: true, access_until: "2027-01-30T03:00:00.000Z" },
        plan: { id: "kiwify-plan-pro", name: "Pro mensal", frequency: "monthly" },
      },
    }),
    NOW,
  );
  assert.equal(event.subscriptionStatus, "cancelled");
  assert.equal(event.currentPeriodEnd, "2027-01-30T03:00:00.000Z");
  assert.equal(event.cancelAtPeriodEnd, true);
});

test("atraso vira past_due; boleto gerado não libera nada", async () => {
  const late = normalizeKiwifyEvent(
    approvedPayload({ webhook_event_type: "subscription_late", order_status: "refused" }),
    NOW,
  );
  assert.equal(late.action, "past_due");
  assert.equal(late.subscriptionStatus, "past_due");

  const store = memoryStore();
  const boleto = approvedPayload({
    order_id: "order-3",
    order_status: "waiting_payment",
    webhook_event_type: "billet_created",
  });
  const { rawBody, signature } = await signed(boleto);
  const result = await handleKiwifyWebhook({ rawBody, signature, tokens: [TOKEN], store, now: NOW });
  assert.equal(result.status, 200);
  assert.equal(result.body.ignored, true);
  assert.equal(store.entitlements.length, 0);
});

test("mapeamento de plano: plan_id > checkout > valor único > product_id único", () => {
  const plans = PLANS.map((p) =>
    p.code === "start" ? { ...p, kiwifyPlanId: "kp-start", kiwifyProductId: "prod-start" } : p,
  );
  assert.equal(
    matchPlan({ kiwifyPlanId: "kp-start", kiwifyProductId: null, checkoutLink: "akNJX6F", amountCents: 17990 }, plans)?.code,
    "start",
  );
  assert.equal(
    matchPlan({ kiwifyPlanId: null, kiwifyProductId: "prod-start", checkoutLink: null, amountCents: null }, plans)?.code,
    "start",
  );
  assert.equal(
    matchPlan({ kiwifyPlanId: null, kiwifyProductId: null, checkoutLink: "akNJX6F", amountCents: null }, plans)?.code,
    "business",
  );
  assert.equal(
    matchPlan({ kiwifyPlanId: null, kiwifyProductId: null, checkoutLink: null, amountCents: 4990 }, plans)?.code,
    "start",
  );
  assert.equal(
    matchPlan({ kiwifyPlanId: null, kiwifyProductId: null, checkoutLink: null, amountCents: 12345 }, plans),
    null,
  );
});

test("evento sem e-mail fica pending_link sem liberar acesso", async () => {
  const store = memoryStore();
  const payload = approvedPayload({ Customer: { full_name: "Sem Email" } });
  const { rawBody, signature } = await signed(payload);
  const result = await handleKiwifyWebhook({ rawBody, signature, tokens: [TOKEN], store, now: NOW });
  assert.equal(result.status, 200);
  assert.equal(result.body.pendingLink, true);
  assert.equal(store.entitlements.length, 0);
});

test("product_id compartilhado entre planos não mapeia sozinho (produção 2026-12-30)", () => {
  const shared = PLANS.map((p) => ({ ...p, kiwifyProductId: "92da1ac0-fdf8-11f1-bbf0-390a3758e3f6" }));
  // Sem plan.id, checkout nem valor: não pode cair no Start por ser o primeiro.
  assert.equal(
    matchPlan({ kiwifyPlanId: null, kiwifyProductId: "92da1ac0-fdf8-11f1-bbf0-390a3758e3f6", checkoutLink: null, amountCents: null }, shared),
    null,
  );
  // Com valor pago, o fallback distingue: 179,90 = Business.
  assert.equal(
    matchPlan({ kiwifyPlanId: null, kiwifyProductId: "92da1ac0-fdf8-11f1-bbf0-390a3758e3f6", checkoutLink: null, amountCents: 17990 }, shared)?.code,
    "business",
  );
  // Com checkout_link, distingue mesmo com product_id compartilhado.
  assert.equal(
    matchPlan({ kiwifyPlanId: null, kiwifyProductId: "92da1ac0-fdf8-11f1-bbf0-390a3758e3f6", checkoutLink: "vbjvXPU", amountCents: null }, shared)?.code,
    "pro",
  );
});
