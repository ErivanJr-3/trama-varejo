# Trama Varejo

Gestão comercial e financeira para lojas de moda. A aplicação integra catálogo por cor e tamanho, estoque, PDV, recebíveis, compras, despesas e automações. A versão atual é para homologação com contas e dados de teste.

## Instalação

1. Instale Node.js 24, Docker e [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). O CI fixa a CLI em 2.95.3.
2. Instale as dependências com `npm ci`.
3. Execute `supabase start`. A CLI aplica as migrações e carrega `supabase/seed.sql` no projeto local.
4. Copie `.env.example` para `.env.local`. Use `supabase status` para obter a URL e a chave pública local. Configure também a chave de servidor local se quiser testar o portal, webhooks ou o processamento das filas. Guarde as chaves em `.env.local`.
5. Execute `npm run dev` e abra `http://127.0.0.1:3000`. Cadastre uma conta, confirme o cadastro pelo capturador de e-mail local e crie a loja. As páginas privadas ficam sob `/dashboard`.

O arquivo de seed é exclusivo do ambiente local. A demonstração com entrada automática exige uma conta Auth local e as duas variáveis `TRAMA_DEMO_*`. O fluxo é desativado na Vercel.

Em máquinas com espaço reduzido, use a [instalação local com menos serviços](docs/desenvolvimento-local.md) para executar o PostgreSQL, o Supabase Auth e o PostgREST.

## Verificação

```sh
npm run lint
npm run typecheck
npm test
npm run build
supabase test db
npx playwright install chromium
COMMERCE_E2E=1 AUTH_E2E=1 npm run test:e2e
```

Os testes de navegador que gravam dados exigem Supabase local e credenciais locais de servidor. Usam contas e lojas de teste. O GitHub Actions define tarefas de lint, tipos, build, SQL e navegador em ambiente descartável.

## Operação

- [Arquitetura, permissões e modelagem](docs/arquitetura.md)
- [Administração da plataforma e planos piloto](docs/administracao.md)
- [Configuração do Asaas e do WhatsApp](docs/integracoes.md)
- [Publicação, segurança e homologação](docs/homologacao.md)
