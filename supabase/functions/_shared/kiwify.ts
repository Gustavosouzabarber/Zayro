// Núcleo do webhook da Kiwify — lógica pura, sem APIs de Deno ou Node,
// para rodar igual na Edge Function (Deno) e nos testes locais (Node).
//
// Contrato oficial (docs.kiwify.com.br, consultado em 2026-12-30):
// - POST JSON na URL cadastrada; a Kiwify acrescenta ?signature=<hex>.
// - signature = HMAC-SHA1(corpo cru, chave = token do webhook), hex minúsculo.
//   O token nunca é enviado na requisição.
// - Idempotência: order_id + webhook_event_type (período grátis:
//   subscription_id + webhook_event_type; troca de plano:
//   plan_change.id + plan_change.status). A assinatura não protege contra
//   replay — a deduplicação é o que protege.
// - Eventos: order_approved, order_rejected, order_refunded, chargeback,
//   billet_created, pix_created, subscription_renewed, subscription_late,
//   subscription_canceled, subscription_trial_started,
//   subscription_trial_canceled, subscription_plan_changed.
// - Reembolso/chargeback de assinatura cancela a assinatura e gera também
//   subscription_canceled. No chargeback, customer_access NÃO é zerado:
//   remover o acesso a partir do evento chargeback.
// - Cancelamento comum mantém o acesso até customer_access.access_until
//   (fim do período já pago).
// - Payload: Customer { full_name, email }, Product { product_id,
//   product_name }, checkout_link, subscription_id, Subscription { id,
//   status, next_payment, customer_access { has_access, access_until },
//   plan { id, name, frequency } }, Commissions { charge_amount } (centavos).

export type KiwifyAction = "activate" | "past_due" | "cancel" | "record_only" | "ignore";

export interface NormalizedKiwifyEvent {
  eventType: string;
  orderId: string | null;
  orderStatus: string | null;
  providerSubscriptionId: string | null;
  customerEmail: string | null;
  customerName: string | null;
  kiwifyProductId: string | null;
  kiwifyPlanId: string | null;
  checkoutLink: string | null;
  amountCents: number | null;
  action: KiwifyAction;
  /** Status interno resultante em subscriptions/billing_entitlements. */
  subscriptionStatus: "active" | "trialing" | "past_due" | "cancelled" | null;
  /** Fim do período com acesso (ISO), quando o evento define um. */
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  idempotencyKey: string;
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isoOrNull(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Traduz o payload da Kiwify para a decisão interna.
 * `now` é injetável para testes determinísticos.
 */
export function normalizeKiwifyEvent(
  payload: unknown,
  now: Date = new Date(),
): NormalizedKiwifyEvent {
  const body = asRecord(payload);
  const eventType = asString(body.webhook_event_type) ?? "unknown";
  const orderId = asString(body.order_id);
  const orderStatus = asString(body.order_status);
  const subscription = asRecord(body.Subscription);
  const customerAccess = asRecord(subscription.customer_access);
  const plan = asRecord(subscription.plan);
  const planChange = asRecord(body.plan_change);
  const newPlan = asRecord(planChange.new_plan);
  const customer = asRecord(body.Customer);
  const product = asRecord(body.Product);
  const commissions = asRecord(body.Commissions);

  const providerSubscriptionId =
    asString(body.subscription_id) ?? asString(subscription.id);
  const accessUntil = isoOrNull(customerAccess.access_until);
  const nextPayment = isoOrNull(subscription.next_payment);
  const periodEnd = accessUntil ?? nextPayment;
  const nowIso = now.toISOString();

  // Troca de plano aplicada: o plano novo é o que vale a partir de agora.
  const planChangedApplied =
    eventType === "subscription_plan_changed" && asString(planChange.status) === "applied";

  const kiwifyPlanId = planChangedApplied
    ? asString(newPlan.id) ?? asString(plan.id)
    : asString(plan.id);

  let action: KiwifyAction = "ignore";
  let subscriptionStatus: NormalizedKiwifyEvent["subscriptionStatus"] = null;
  let currentPeriodEnd: string | null = null;
  let cancelAtPeriodEnd = false;

  switch (eventType) {
    case "order_approved":
    case "subscription_renewed":
      // Só libera com pagamento confirmado.
      if (orderStatus === "paid" || eventType === "subscription_renewed") {
        action = "activate";
        subscriptionStatus = "active";
        currentPeriodEnd = periodEnd ?? new Date(now.getTime() + MONTH_MS).toISOString();
      } else {
        action = "record_only";
      }
      break;
    case "subscription_trial_started":
      action = "activate";
      subscriptionStatus = "trialing";
      currentPeriodEnd = periodEnd ?? isoOrNull(subscription.trial_end);
      break;
    case "subscription_plan_changed":
      if (planChangedApplied) {
        action = "activate";
        subscriptionStatus = "active";
        currentPeriodEnd = periodEnd;
      } else {
        // Troca agendada: nada muda até ser aplicada.
        action = "record_only";
      }
      break;
    case "subscription_late":
      action = "past_due";
      subscriptionStatus = "past_due";
      currentPeriodEnd = periodEnd;
      break;
    case "subscription_canceled":
      action = "cancel";
      subscriptionStatus = "cancelled";
      if (orderStatus === "refunded" || customerAccess.has_access === false) {
        // Reembolso: acesso termina na data do evento.
        currentPeriodEnd = accessUntil ?? nowIso;
      } else {
        // Cancelamento comum: acesso até o fim do período já pago.
        currentPeriodEnd = periodEnd;
        cancelAtPeriodEnd = true;
      }
      break;
    case "order_refunded":
    case "chargeback":
    case "subscription_trial_canceled":
      // Bloqueio imediato (no chargeback a Kiwify não zera customer_access).
      action = "cancel";
      subscriptionStatus = "cancelled";
      currentPeriodEnd = eventType === "subscription_trial_canceled" ? accessUntil ?? nowIso : nowIso;
      break;
    case "billet_created":
    case "pix_created":
    case "order_rejected":
      // Boleto/Pix gerado e compra recusada não liberam nem bloqueiam:
      // a renovação recusada chega também como subscription_late.
      action = "record_only";
      break;
    default:
      action = "ignore";
  }

  let idempotencyKey: string;
  if (eventType === "subscription_plan_changed" && asString(planChange.id)) {
    idempotencyKey = `kiwify:plan_change:${asString(planChange.id)}:${asString(planChange.status) ?? "unknown"}`;
  } else if (orderId) {
    idempotencyKey = `kiwify:${orderId}:${eventType}`;
  } else if (providerSubscriptionId) {
    idempotencyKey = `kiwify:sub:${providerSubscriptionId}:${eventType}`;
  } else {
    idempotencyKey = `kiwify:unknown:${eventType}:${nowIso}`;
  }

  return {
    eventType,
    orderId,
    orderStatus,
    providerSubscriptionId,
    customerEmail: asString(customer.email)?.toLowerCase() ?? null,
    customerName: asString(customer.full_name),
    kiwifyProductId: asString(product.product_id),
    kiwifyPlanId,
    checkoutLink: asString(body.checkout_link),
    amountCents: asNumber(commissions.charge_amount) ?? asNumber(commissions.product_base_price),
    action,
    subscriptionStatus,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    idempotencyKey,
  };
}

// ---------------------------------------------------------------------------
// Assinatura HMAC-SHA1 (WebCrypto: disponível em Deno e Node 20+)
// ---------------------------------------------------------------------------

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacSha1Hex(rawBody: string, token: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(token),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return [...new Uint8Array(signature)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

/**
 * Valida ?signature= contra o corpo cru. Aceita mais de um token para
 * permitir a troca de token sem perder reenvios (recomendação da Kiwify).
 * Sem token configurado, nada é aceito: assinatura com chave vazia não
 * prova origem.
 */
export async function verifyKiwifySignature(
  rawBody: string,
  signature: string | null,
  tokens: Array<string | null | undefined>,
): Promise<boolean> {
  if (!signature || !/^[0-9a-f]{40}$/i.test(signature)) return false;
  const validTokens = tokens.filter((t): t is string => Boolean(t && t.trim()));
  if (validTokens.length === 0) return false;
  for (const token of validTokens) {
    const expected = await hmacSha1Hex(rawBody, token);
    if (timingSafeEqualHex(expected, signature.toLowerCase())) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Mapeamento de plano
// ---------------------------------------------------------------------------

export interface PlanCandidate {
  id: string;
  code: string;
  priceMonthly: number;
  kiwifyProductId: string | null;
  kiwifyPlanId: string | null;
  kiwifyCheckoutUrl: string | null;
}

/** Código do link de checkout: https://pay.kiwify.com.br/Vlouteb -> Vlouteb */
export function checkoutCodeFromUrl(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/pay\.kiwify\.com\.br\/([A-Za-z0-9]+)/);
  return match ? match[1] : null;
}

/**
 * Identifica o plano interno, nesta ordem:
 * 1. Subscription.plan.id == plans.kiwify_plan_id (identificador da oferta)
 * 2. checkout_link == código de plans.kiwify_checkout_url
 * 3. valor cobrado == plans.price_monthly (centavos), só quando um único
 *    plano bate com o valor (49,90/99,90/179,90 são distintos)
 * 4. Product.product_id == plans.kiwify_product_id, SOMENTE se um único
 *    plano tiver esse product_id. Em produção (2026-12-30) os 3 planos
 *    compartilham o mesmo kiwify_product_id e kiwify_plan_id é NULL, então
 *    product_id sozinho NÃO distingue o plano comprado — usá-lo aqui
 *    liberaria o Start para qualquer compra.
 */
export function matchPlan(
  event: Pick<NormalizedKiwifyEvent, "kiwifyPlanId" | "kiwifyProductId" | "checkoutLink" | "amountCents">,
  plans: PlanCandidate[],
): PlanCandidate | null {
  if (event.kiwifyPlanId) {
    const byPlan = plans.find((p) => p.kiwifyPlanId === event.kiwifyPlanId);
    if (byPlan) return byPlan;
  }
  if (event.checkoutLink) {
    const byCheckout = plans.find(
      (p) => checkoutCodeFromUrl(p.kiwifyCheckoutUrl) === event.checkoutLink,
    );
    if (byCheckout) return byCheckout;
  }
  if (event.amountCents !== null) {
    const byAmount = plans.filter(
      (p) => Math.round(p.priceMonthly * 100) === event.amountCents,
    );
    if (byAmount.length === 1) return byAmount[0];
  }
  if (event.kiwifyProductId) {
    const byProduct = plans.filter((p) => p.kiwifyProductId === event.kiwifyProductId);
    if (byProduct.length === 1) return byProduct[0];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Processamento com store injetável (Supabase na função, mock nos testes)
// ---------------------------------------------------------------------------

export interface EntitlementUpsert {
  providerSubscriptionId: string;
  customerEmail: string;
  customerName: string | null;
  planId: string;
  planCode: string;
  status: "active" | "trialing" | "past_due" | "cancelled";
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  lastOrderId: string | null;
}

export interface KiwifyStore {
  /** Registra o evento; "duplicate" se a chave já foi processada com sucesso. */
  claimEvent(event: NormalizedKiwifyEvent, payload: unknown): Promise<"new" | "duplicate">;
  markEvent(idempotencyKey: string, status: "processed" | "ignored" | "failed" | "pending_link", error?: string): Promise<void>;
  listPlans(): Promise<PlanCandidate[]>;
  /** Preenche plans.kiwify_plan_id quando ainda vazio (primeiro evento real). */
  backfillPlanIdentifiers(planId: string, ids: { kiwifyProductId: string | null; kiwifyPlanId: string | null }): Promise<void>;
  /**
   * Grava/atualiza o direito de acesso do comprador (billing_entitlements)
   * e, se já houver barbearia vinculada, espelha em subscriptions.
   * Retorna true se já estava vinculado a uma barbearia.
   */
  upsertEntitlement(data: EntitlementUpsert): Promise<{ linkedToShop: boolean }>;
}

export interface WebhookResult {
  status: number;
  body: Record<string, unknown>;
}

export async function handleKiwifyWebhook(input: {
  rawBody: string;
  signature: string | null;
  tokens: Array<string | null | undefined>;
  store: KiwifyStore;
  now?: Date;
}): Promise<WebhookResult> {
  const valid = await verifyKiwifySignature(input.rawBody, input.signature, input.tokens);
  if (!valid) return { status: 401, body: { error: "Invalid signature" } };

  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    return { status: 400, body: { error: "Invalid JSON" } };
  }

  const event = normalizeKiwifyEvent(payload, input.now ?? new Date());

  try {
    const claim = await input.store.claimEvent(event, payload);
    if (claim === "duplicate") {
      return { status: 200, body: { ok: true, duplicate: true, event: event.eventType } };
    }

    if (event.action === "ignore" || event.action === "record_only") {
      await input.store.markEvent(event.idempotencyKey, "ignored");
      return { status: 200, body: { ok: true, ignored: true, event: event.eventType } };
    }

    // Sem e-mail ou sem id de assinatura não há como vincular a compra:
    // registra para liberação manual assistida, sem liberar acesso.
    if (!event.customerEmail || !event.providerSubscriptionId || !event.subscriptionStatus) {
      await input.store.markEvent(
        event.idempotencyKey,
        "pending_link",
        "Evento sem e-mail do comprador ou sem subscription_id; vincular manualmente.",
      );
      return { status: 200, body: { ok: true, pendingLink: true, event: event.eventType } };
    }

    const plans = await input.store.listPlans();
    const plan = matchPlan(event, plans);
    if (!plan) {
      await input.store.markEvent(
        event.idempotencyKey,
        "pending_link",
        "Plano não identificado (kiwify_plan_id/product_id/checkout_link/valor sem correspondência).",
      );
      return { status: 200, body: { ok: true, pendingLink: true, event: event.eventType } };
    }

    // Preenche kiwify_plan_id no primeiro evento real identificável.
    // kiwify_product_id NÃO é preenchido: em produção ele é compartilhado
    // pelos 3 planos e não serve como chave de mapeamento.
    if (event.kiwifyPlanId && !plan.kiwifyPlanId) {
      await input.store.backfillPlanIdentifiers(plan.id, {
        kiwifyProductId: null,
        kiwifyPlanId: event.kiwifyPlanId,
      });
    }

    const { linkedToShop } = await input.store.upsertEntitlement({
      providerSubscriptionId: event.providerSubscriptionId,
      customerEmail: event.customerEmail,
      customerName: event.customerName,
      planId: plan.id,
      planCode: plan.code,
      status: event.subscriptionStatus,
      currentPeriodEnd: event.currentPeriodEnd,
      cancelAtPeriodEnd: event.cancelAtPeriodEnd,
      lastOrderId: event.orderId,
    });

    await input.store.markEvent(event.idempotencyKey, "processed");
    return {
      status: 200,
      body: { ok: true, event: event.eventType, plan: plan.code, linkedToShop },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    try {
      await input.store.markEvent(event.idempotencyKey, "failed", message);
    } catch {
      // Se nem o log grava, o 500 faz a Kiwify reenviar.
    }
    return { status: 500, body: { error: "Processing failed" } };
  }
}
