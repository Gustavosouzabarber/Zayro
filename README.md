# ZAYRO

Plataforma SaaS de gestão para barbearias. Interface inicial em Next.js 15, React 19 e Supabase Auth.

## Requisitos
- Node.js 20+
- Projeto Supabase configurado

## Configuração
1. Copie `.env.example` para `.env.local`.
2. Preencha `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` com a URL e a chave pública (publishable/anon) do projeto Supabase.
3. Execute `npm install` e `npm run dev`.

## Estado atual
Este commit contém a fundação visual e o formulário de autenticação. Ainda não representa um produto pronto para produção: o painel operacional, fluxos completos de agenda, caixa, estoque, permissões, cobrança, testes e revisão de segurança precisam ser concluídos e validados. Nunca coloque `service_role` ou segredos no frontend ou no repositório.
