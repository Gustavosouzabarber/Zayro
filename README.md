# ZAYRO

SaaS de gestão para barbearias, com painel operacional, agendamento público e base administrativa multiempresa.

## Stack
- Next.js 15 / React 19 / TypeScript
- Supabase Auth, PostgreSQL com Row Level Security e Edge Functions
- GitHub Actions para type-check e build de produção

## Funcionalidades implementadas no código
- Cadastro e login com Supabase Auth.
- Criação de barbearia com função server-side protegida por JWT.
- Painel por barbearia: clientes, profissionais, serviços, agenda, caixa, comissões, estoque e movimentações.
- Edição e exclusão de cadastros operacionais compatíveis.
- Configuração semanal de expediente, fuso horário e intervalo de agendamento.
- Página pública de agendamento por slug, consultando catálogo e horários disponíveis no servidor.
- Painel global de operação: visão de barbearias, CRUD de planos e atualização administrativa de status de assinatura.
- Políticas RLS e funções auxiliares para isolamento multi-tenant e administradores globais.

## Supabase
Projeto: `bcafvksvnotbcfgjsdxz`

Edge Functions ativas:
- `create-barbershop` — exige JWT.
- `public-booking` — endpoint público com catálogo, disponibilidade, reserva e limitação de requisições.

A chave `service_role` é usada somente no ambiente servidor das Edge Functions. Nunca coloque secrets no navegador, no repositório ou em mensagens.

## Configuração local
Requer Node.js 20+.

1. Copie `.env.example` para `.env.local`.
2. Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` com os valores públicos do projeto Supabase.
3. Execute `npm install`, `npm run dev` e abra `http://localhost:3000`.

## Verificação automatizada
O GitHub Actions executa `npm install`, `npx tsc --noEmit` e `npm run build`.

## Etapas obrigatórias antes de produção
O projeto ainda não está publicado nem pronto para receber clientes reais. Antes disso:
1. Configurar hospedagem, domínio, variáveis públicas e URLs de redirecionamento do Supabase Auth.
2. Criar a primeira conta de usuário pelo formulário de cadastro; confirmar o e-mail, se a confirmação estiver habilitada.
3. Promover essa conta a administradora global por um procedimento administrativo seguro, usando o UUID da conta — nunca habilitar automaticamente o primeiro cadastro público como administrador.
4. Configurar planos e preços comerciais reais.
5. Integrar um gateway de pagamento recorrente e validar webhooks/assinaturas.
6. Testar cadastro, isolamento entre barbearias, agenda, conflitos de horários, fuso horário, permissões, estoque e financeiro com dados de teste.
7. Realizar revisão final de segurança, privacidade/LGPD, backups, monitoramento e recuperação.

## Estado atual
O build de produção e o type-check passaram no GitHub Actions. As Edge Functions estão ativas e o Supabase não apontou alertas críticos nos checks executados. Isso não substitui testes ponta a ponta com usuários reais. Neste momento o projeto ainda não tem usuários Auth nem administradores globais cadastrados; também não há hospedagem/domínio ou cobrança recorrente configurados.

