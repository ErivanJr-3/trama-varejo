# Trama Varejo

Gestão comercial e financeira para lojas de moda. A aplicação integra catálogo por cor e tamanho, estoque, PDV, recebíveis, compras, despesas e automações.

## Instalação

Instale Node.js 24 e Docker com Compose. Depois configure o PostgreSQL, o Better Auth e a caixa de e-mails local. [Passo a passo do ambiente local](docs/desenvolvimento-local.md)

## Verificação

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run db:test
npx playwright install chromium
COMMERCE_E2E=1 AUTH_E2E=1 DEMO_E2E=1 npm run test:e2e
```

Os testes SQL e de navegador que gravam dados exigem PostgreSQL e Mailpit locais com contas fictícias. O GitHub Actions instala os serviços e executa a verificação em um ambiente descartável.

## Operação

- [Arquitetura, permissões e modelagem](docs/arquitetura.md)
- [Administração da plataforma e planos piloto](docs/administracao.md)
- [Configuração do Asaas e do WhatsApp](docs/integracoes.md)
- [Publicação, segurança e homologação](docs/homologacao.md)
