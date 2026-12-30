# ZAYRO

SaaS de gestão para barbearias, com painel operacional, agendamento público e base administrativa multiempresa.

## Stack
- Next.js 15 / React 19 / TypeScript
- Supabase Auth, PostgreSQL com Row Level Security e Edge Functions (Deno)
- Kiwify para cobrança recorrente (checkout + webhook)
- GitHub Actions para testes, type-check e build de produção

## Funcionalidades implementadas no código
- Cadastro, login e recuperação de senha com Supabase Auth (`/redefinir-senha`).
- Criação de barbearia com função server-side protegida por JWT.
- Painel por barbearia: clientes, profissionais, serviços, agenda, caixa, comissões, estoque e movimentações.
- Edição e exclusão de cadastros operacionais compatíveis.
- Configuração semanal de expediente, fuso horário e intervalo de agendamento.
- Página pública de agendamento por slug, consultando catálogo e horários disponíveis no servidor.
- Página pública de planos (Start R$49,90 / Pro R$99,90 / Business R$179,90; limites de 1/5/15 profissionais) com checkout Kiwify. Preços/limites confirmados por Gustavo em 2026-12-30; a migration da Fase B atualiza a tabela `plans` em produção (hoje 39,90/79,90/129,90) para esses valores.
- **Paywall**: o painel operacional (e a tela de expediente) só abre com assinatura ativa/trialing ou período pago vigente. Admin global nunca é bloqueado. Regra central em `src/lib/billing.ts` (`ACCESS_RULES`), espelhada na função SQL `zayro_shop_access`. Sem período de teste por padrão (`trialDays: 0`).
- **Webhook Kiwify** (`supabase/functions/kiwify-webhook`): valida a assinatura HMAC-SHA1 do corpo cru, é idempotente por `order_id + webhook_event_type`, registra tudo em `billing_events`, grava o direito de acesso em `billing_entitlements` e espelha em `subscriptions` quando a barbearia já está vinculada.
- **Vínculo pós-compra**: quem compra antes de ter conta se cadastra com o mesmo e-mail da compra, confirma o e-mail, cria a barbearia e a assinatura é vinculada automaticamente (`claim_billing_entitlement`).
- Páginas de Termos de Uso (`/termos`) e Privacidade/LGPD (`/privacidade`) — minutas para revisão antes da venda.
- Painel global de operação: visão de barbearias, CRUD de planos e atualização administrativa de status de assinatura.
- Políticas RLS e funções auxiliares para isolamento multi-tenant e administradores globais.

## Supabase
Projeto: `bcafvksvnotbcfgjsdxz`

Edge Functions:
- `create-barbershop` — exige JWT. Versão reconciliada com o paywall neste repo: cria barbearia/dono/profissional inicial e NÃO cria assinatura (a versão antiga em produção criava assinatura Pro gratuita — substituir na Fase B).
- `public-booking` — endpoint público com catálogo, disponibilidade, reserva e limitação de requisições. (Ainda não versionada neste repo — exportar na Fase B.)
- `sales-lead-capture` — captação de leads do formulário de contato.
- `kiwify-webhook` — webhook de cobrança. Publicar com **verify_jwt desativado** (quem chama é a Kiwify); a autenticação é a assinatura HMAC.
- `_shared/kiwify.ts` — núcleo puro do webhook (parse, assinatura, mapeamento de plano), testado localmente.

A chave `service_role` é usada somente no ambiente servidor das Edge Functions. Nunca coloque secrets no navegador, no repositório ou em mensagens.

> Atenção: o schema base do banco e as funções `create-barbershop`/`public-booking` ainda vivem só dentro do projeto Supabase. Exportar tudo para este repo é item da Fase B — sem isso o repo sozinho não reconstrói o sistema.

## Configuração local
Requer Node.js 22+ para rodar os testes (o app roda em Node 20+).

1. Copie `.env.example` para `.env.local`.
2. Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` com os valores públicos do projeto Supabase.
3. Execute `npm ci`, `npm run dev` e abra `http://localhost:3000`.

## Variáveis de ambiente
App (navegador, valores públicos):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Secrets das Edge Functions (Supabase > Edge Functions > Secrets — nunca no repo):
- `KIWIFY_WEBHOOK_SECRET` — nome que já existe em produção; token cadastrado no webhook da Kiwify, chave do HMAC-SHA1. (`KIWIFY_WEBHOOK_TOKEN` é aceito como compatibilidade.)
- `KIWIFY_WEBHOOK_SECRET_PREVIOUS` — opcional, só durante a troca de token.
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_SECRET_KEYS` — injetadas pelo Supabase.

## Testes
```bash
npm test          # testes unitários (paywall + webhook Kiwify), sem rede
npx tsc --noEmit  # type-check
npm run build     # build de produção
```
Os testes ficam em `tests/` e usam o runner nativo do Node (`node --test`), importando a lógica TypeScript direto (`src/lib/billing.ts` e `supabase/functions/_shared/kiwify.ts`). Incluem o vetor de assinatura oficial da documentação da Kiwify.

## Cadastrar o webhook na Kiwify (quando o Supabase estiver ativo)
1. Aplique a migration `supabase/migrations/202612300001_billing_paywall_kiwify.sql` e publique a função `kiwify-webhook` com verify_jwt desativado.
2. O secret `KIWIFY_WEBHOOK_SECRET` já existe em produção — confirme que o token cadastrado na Kiwify é o mesmo valor (sem expor o valor em chat/repo).
3. Na Kiwify: **Apps > Webhooks > Criar webhook**, URL `https://<projeto>.supabase.co/functions/v1/kiwify-webhook`, produtos do ZAYRO, token igual ao secret.
4. Ative os gatilhos: `compra_aprovada`, `compra_recusada`, `compra_reembolsada`, `chargeback`, `subscription_renewed`, `subscription_late`, `subscription_canceled` (e `subscription_trial_started`/`subscription_trial_canceled`/`subscription_plan_changed` se forem usados).
5. Use **Testar Webhook** e confira o registro em `billing_events`. Eventos de teste têm dados fictícios e caem em `pending_link` ou são ignorados — não liberam acesso real.
6. No primeiro evento real, `kiwify_plan_id` do plano comprado é preenchido automaticamente a partir do mapeamento por checkout/valor; confira em `plans` depois. Atenção: em produção os 3 planos compartilham o mesmo `kiwify_product_id`, que por isso NÃO é usado para distinguir o plano.
7. Faça uma compra de teste ponta a ponta: pagar → cadastrar com o mesmo e-mail → criar barbearia → painel liberado; depois cancelar/reembolsar → painel bloqueado ao fim do período (reembolso bloqueia na hora).

## O que falta (fases B–E)
- **Fase B — Supabase**: reativar o projeto (decidir plano gratuito x Pro), aplicar migrations, exportar schema base + RLS + `create-barbershop`/`public-booking` para o repo, criar a conta do dono e promover a admin global por UUID, configurar redirects do Auth (incl. `/redefinir-senha`) e e-mails.
- **Fase C — Deploy**: publicar o Next.js (Railway ou Vercel), domínio próprio, variáveis públicas, atualizar CORS da função de leads e redirects do Supabase.
- **Fase D — Checkout**: confirmar produtos recorrentes e preços na Kiwify, cadastrar o webhook (passo a passo acima), compra de teste ponta a ponta.
- **Fase E — Piloto e venda**: piloto fechado (Abraão + 2–3 barbearias), corrigir o que quebrar, revisar Termos/Privacidade, canal de suporte e só então abrir a venda.

Decisões ainda abertas: teste grátis ou paga para entrar, Supabase Pro já ou depois (Gustavo escolheu reativar no gratuito em 2026-12-30), Railway ou Vercel e qual domínio. Preços/limites decididos: 49,90/99,90/179,90 e 1/5/15.

## Estado atual
Fase A concluída e código adaptado à produção em 2026-12-30 (preços reais, schema real `shop_id`/`active`, env `KIWIFY_WEBHOOK_SECRET`, nova `create-barbershop` sem assinatura gratuita). Supabase reativado no plano gratuito e inspecionado; pacote de aplicação da Fase B em `~/workspace/zayro-audit/fase-b-pacote-2026-12-30.md`. Ainda falta aplicar a Fase B no painel, hospedagem/domínio e o webhook cadastrado na Kiwify.
