# ZAYRO

Sistema SaaS de gestão para barbearias, construído com Next.js 15, React 19 e Supabase.

## O que já está conectado
- Login e criação de conta com Supabase Auth.
- Criação da primeira barbearia pela Edge Function protegida `create-barbershop`.
- Seleção da unidade associada ao usuário.
- Painel de resumo com dados do banco.
- Cadastros básicos de clientes, profissionais, serviços, lançamentos de caixa e produtos de estoque.
- Consulta inicial da agenda.
- RLS habilitado nas tabelas do banco; as consultas são sempre limitadas à unidade selecionada e também protegidas pelas políticas do banco.

## Banco Supabase
Projeto: `bcafvksvnotbcfgjsdxz`.

Tabelas existentes: `barbershops`, `shop_members`, `barbers`, `clients`, `services`, `appointments`, `cash_entries`, `commissions`, `inventory_items`, `stock_movements`.

A função `create-barbershop` está publicada com verificação JWT ativada. A chave service role é usada somente no ambiente servidor da função, nunca no navegador.

## Rodar localmente
Requisitos: Node.js 20+.

1. Copie `.env.example` para `.env.local`.
2. Preencha `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` com a URL e a chave pública (publishable/anon) do projeto.
3. Execute `npm install`, `npm run dev` e abra `http://localhost:3000`.

## Estado e limitações importantes
Esta é uma versão funcional inicial em desenvolvimento, não um produto certificado para produção. Ainda precisam ser implementados e testados: edição e exclusão de registros, fluxo completo de agendamento com validação de conflitos/horários, detalhes de clientes e histórico, fechamento de caixa e despesas com relatórios, cálculo e pagamento de comissões, movimentação transacional de estoque, permissões granulares por função, portal público de agendamento, painel global do operador ZAYRO, planos e cobrança recorrente, notificações, testes automatizados, monitoramento e revisão LGPD.

O build e os testes automatizados ainda não foram executados neste ambiente. Não há URL pública de produção configurada.

Nunca coloque `service_role`, secret keys ou credenciais privadas no frontend ou no GitHub.
