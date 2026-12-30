// Regra central de acesso do ZAYRO (paywall).
//
// Esta é a ÚNICA fonte da regra no cliente. A mesma regra está espelhada em
// SQL na função `public.zayro_shop_access` (migration
// 202612300001_billing_paywall_kiwify.sql) — ao mudar aqui, mude lá também.
//
// Decisão pendente de Gustavo: período de teste grátis. Hoje TRIAL_DAYS = 0
// (paga para entrar). Para oferecer teste, basta subir este número e criar a
// assinatura com status "trialing" e current_period_end = fim do teste;
// nenhum outro código precisa mudar.
export const ACCESS_RULES = {
  /** Dias de teste grátis para novas barbearias. 0 = sem teste (padrão atual). */
  trialDays: 0,
  /**
   * Dias extras de acesso após o fim do período pago quando a cobrança
   * atrasa (status "past_due"). 0 = bloqueia ao fim do período pago.
   */
  pastDueGraceDays: 0,
} as const;

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "cancelled"
  | "canceled"
  | "incomplete"
  | "pending"
  | string;

export interface SubscriptionLike {
  status?: SubscriptionStatus | null;
  current_period_end?: string | Date | null;
}

export type AccessReason =
  | "platform_admin"
  | "active_subscription"
  | "trial"
  | "paid_period_remaining"
  | "past_due_grace"
  | "no_subscription"
  | "subscription_expired"
  | "subscription_past_due"
  | "subscription_cancelled"
  | "subscription_incomplete";

export interface AccessDecision {
  allowed: boolean;
  reason: AccessReason;
  /** Fim do período que garante o acesso, quando houver. */
  accessUntil: Date | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Uma assinatura, sozinha, libera o painel neste instante? */
export function subscriptionGrantsAccess(
  subscription: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): AccessDecision {
  if (!subscription || !subscription.status) {
    return { allowed: false, reason: "no_subscription", accessUntil: null };
  }
  const status = String(subscription.status).toLowerCase();
  const periodEnd = toDate(subscription.current_period_end);
  const periodStillValid = periodEnd === null || periodEnd.getTime() > now.getTime();

  if (status === "active") {
    return periodStillValid
      ? { allowed: true, reason: "active_subscription", accessUntil: periodEnd }
      : { allowed: false, reason: "subscription_expired", accessUntil: periodEnd };
  }
  if (status === "trialing") {
    return periodStillValid
      ? { allowed: true, reason: "trial", accessUntil: periodEnd }
      : { allowed: false, reason: "subscription_expired", accessUntil: periodEnd };
  }
  if (status === "cancelled" || status === "canceled") {
    // Cancelar não apaga o período já pago: acesso até current_period_end.
    // Reembolso/chargeback gravam current_period_end = data do evento,
    // então o bloqueio é imediato nesses casos.
    return periodEnd !== null && periodEnd.getTime() > now.getTime()
      ? { allowed: true, reason: "paid_period_remaining", accessUntil: periodEnd }
      : { allowed: false, reason: "subscription_cancelled", accessUntil: periodEnd };
  }
  if (status === "past_due") {
    const graceEnd = periodEnd
      ? new Date(periodEnd.getTime() + ACCESS_RULES.pastDueGraceDays * DAY_MS)
      : null;
    return graceEnd !== null && graceEnd.getTime() > now.getTime()
      ? { allowed: true, reason: "past_due_grace", accessUntil: graceEnd }
      : { allowed: false, reason: "subscription_past_due", accessUntil: periodEnd };
  }
  return { allowed: false, reason: "subscription_incomplete", accessUntil: periodEnd };
}

export interface AccessInput {
  isPlatformAdmin?: boolean;
  subscriptions?: SubscriptionLike[] | null;
  now?: Date;
}

/** Decisão final do paywall para uma barbearia. */
export function evaluateAccess(input: AccessInput): AccessDecision {
  if (input.isPlatformAdmin) {
    return { allowed: true, reason: "platform_admin", accessUntil: null };
  }
  const now = input.now ?? new Date();
  const subscriptions = input.subscriptions ?? [];
  if (subscriptions.length === 0) {
    return { allowed: false, reason: "no_subscription", accessUntil: null };
  }
  let bestDenied: AccessDecision | null = null;
  for (const subscription of subscriptions) {
    const decision = subscriptionGrantsAccess(subscription, now);
    if (decision.allowed) return decision;
    // Guarda o motivo mais informativo para a tela de bloqueio:
    // inadimplência/cancelamento explicam mais que "sem assinatura".
    if (
      !bestDenied ||
      (bestDenied.reason === "subscription_incomplete" && decision.reason !== "subscription_incomplete")
    ) {
      bestDenied = decision;
    }
  }
  return bestDenied ?? { allowed: false, reason: "no_subscription", accessUntil: null };
}

/** Texto curto e direto para a tela de bloqueio, por motivo. */
export function accessReasonMessage(reason: AccessReason): string {
  switch (reason) {
    case "no_subscription":
      return "Sua barbearia ainda não tem uma assinatura ativa do ZAYRO. Escolha um plano para liberar o painel de gestão.";
    case "subscription_past_due":
      return "A última cobrança da sua assinatura não foi confirmada e o período pago terminou. Regularize o pagamento para voltar ao painel — seus dados continuam guardados.";
    case "subscription_cancelled":
      return "Sua assinatura foi cancelada e o período pago já terminou. Assine novamente para voltar ao painel — seus dados continuam guardados.";
    case "subscription_expired":
      return "O período da sua assinatura terminou. Renove para voltar ao painel — seus dados continuam guardados.";
    case "subscription_incomplete":
      return "Sua assinatura ainda não foi confirmada. Se você já pagou, aguarde alguns minutos e verifique novamente; se o pagamento foi por boleto, a confirmação pode levar até 2 dias úteis.";
    default:
      return "Assine um plano do ZAYRO para liberar o painel de gestão.";
  }
}
