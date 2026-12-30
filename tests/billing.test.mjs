import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACCESS_RULES,
  evaluateAccess,
  subscriptionGrantsAccess,
} from "../src/lib/billing.ts";

const NOW = new Date("2026-12-30T12:00:00.000Z");
const FUTURE = "2027-01-30T12:00:00.000Z";
const PAST = "2026-12-01T12:00:00.000Z";

test("sem teste grátis por padrão (decisão pendente de Gustavo)", () => {
  assert.equal(ACCESS_RULES.trialDays, 0);
});

test("admin global nunca é bloqueado", () => {
  const decision = evaluateAccess({ isPlatformAdmin: true, subscriptions: [], now: NOW });
  assert.equal(decision.allowed, true);
  assert.equal(decision.reason, "platform_admin");
});

test("sem assinatura bloqueia", () => {
  const decision = evaluateAccess({ subscriptions: [], now: NOW });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "no_subscription");
});

test("assinatura ativa dentro do período libera", () => {
  const decision = evaluateAccess({
    subscriptions: [{ status: "active", current_period_end: FUTURE }],
    now: NOW,
  });
  assert.equal(decision.allowed, true);
  assert.equal(decision.reason, "active_subscription");
});

test("assinatura ativa com período vencido bloqueia", () => {
  const decision = subscriptionGrantsAccess(
    { status: "active", current_period_end: PAST },
    NOW,
  );
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "subscription_expired");
});

test("trialing dentro do período libera", () => {
  const decision = subscriptionGrantsAccess(
    { status: "trialing", current_period_end: FUTURE },
    NOW,
  );
  assert.equal(decision.allowed, true);
  assert.equal(decision.reason, "trial");
});

test("cancelada mantém acesso até o fim do período pago", () => {
  const decision = subscriptionGrantsAccess(
    { status: "cancelled", current_period_end: FUTURE },
    NOW,
  );
  assert.equal(decision.allowed, true);
  assert.equal(decision.reason, "paid_period_remaining");
});

test("cancelada com período terminado bloqueia (reembolso/chargeback)", () => {
  const decision = subscriptionGrantsAccess(
    { status: "cancelled", current_period_end: NOW.toISOString() },
    NOW,
  );
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "subscription_cancelled");
});

test("inadimplente após o período bloqueia sem carência", () => {
  const decision = subscriptionGrantsAccess(
    { status: "past_due", current_period_end: PAST },
    NOW,
  );
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "subscription_past_due");
});

test("assinatura incompleta/pendente bloqueia", () => {
  for (const status of ["incomplete", "pending"]) {
    const decision = subscriptionGrantsAccess({ status, current_period_end: FUTURE }, NOW);
    assert.equal(decision.allowed, false);
    assert.equal(decision.reason, "subscription_incomplete");
  }
});

test("uma assinatura válida entre várias libera", () => {
  const decision = evaluateAccess({
    subscriptions: [
      { status: "cancelled", current_period_end: PAST },
      { status: "active", current_period_end: FUTURE },
    ],
    now: NOW,
  });
  assert.equal(decision.allowed, true);
});

test("motivo de bloqueio prefere inadimplência a incompleta", () => {
  const decision = evaluateAccess({
    subscriptions: [
      { status: "incomplete", current_period_end: null },
      { status: "past_due", current_period_end: PAST },
    ],
    now: NOW,
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "subscription_past_due");
});
