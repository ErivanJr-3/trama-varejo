# Arquitetura da Trama

O Next.js App Router renderiza a interface e resolve a sessão no servidor. Better Auth gerencia e-mails, recuperação, sessão e MFA TOTP. O PostgreSQL é a fonte de verdade para catálogo, vendas, estoque, pagamentos e histórico. Vercel executa a aplicação web e o endpoint de processamento da fila. Um agendador externo invoca esse endpoint em intervalos regulares.

## Organização do código

| Caminho | Responsabilidade |
| --- | --- |
| `app/(app)` | Painel e módulos protegidos por sessão e organização |
| `app/(auth)` e `app/auth` | Cadastro, login, confirmação, recuperação, MFA e onboarding |
| `app/api` | Busca, exportações, webhooks e disparo do processamento |
| `components` | Interface, navegação, formulários e gráficos |
| `lib/commerce`, `lib/dashboard`, `lib/operations` | Validação, consultas e operações de vendas, painel e compras |
| `lib/integrations` | Clientes de API, armazenamento cifrado, processamento e retentativas |
| `lib/portal` | Escopo e sessão de acesso do cliente |
| `db/migrations` e `db/tests` | Esquema, permissões, transações e testes de banco |

## Domínios

- **Identidade.** `organizations`, `organization_members`, `organization_settings` e convites vinculam contas da Trama a papéis. Ao trocar de loja, as operações conferem a organização selecionada e os vínculos ativos.
- **Catálogo e estoque.** `products` tem diversas `product_variants`. Por loja, SKU e combinações de cor e tamanho são únicos. O histórico em `inventory_movements` associa a quantidade e a justificativa a um usuário e, quando cabível, à venda ou à compra.
- **Vendas.** `sales`, `sale_items` e `receivables` registram valor e custo em centavos. A confirmação bloqueia as variações em ordem determinística e registra a venda, as parcelas e a movimentação em uma transação. A chave de operação permite retentar sem duplicar o efeito.
- **Compras e fluxo de caixa.** Fornecedores, pedidos, itens e despesas se relacionam por organização. O recebimento registra o estoque e a conta a pagar na mesma transação. Recebimentos e pagamentos de despesas alimentam os valores realizados e projetados.
- **Integrações.** Configurações e credenciais por loja, clientes vinculados ao Asaas, boletos, eventos de webhook, mensagens, regras e trabalhos em fila persistem no banco. A fila reserva lotes com bloqueio, retenta falhas recuperáveis e sinaliza operações ambíguas para revisão.
- **Portal.** Um link temporário e de uso único dá acesso às compras e aos recebíveis de um único cliente. O banco armazena somente os hashes do link e da sessão, com expiração. A sessão usa cookie HTTP-only e escopo restrito.
- **Plataforma.** A lista de administradores, os planos piloto, os vínculos de assinatura e a auditoria global ficam em um esquema privado. A administração exige MFA e uma sessão vigente. Alterações de plano ou acesso registram o motivo e usam dados de cadastro das organizações.
- **Auditoria.** Mutações sensíveis registram organização, usuário, entidade e horário. A aplicação restringe a leitura do histórico e as contas operacionais não modificam registros de auditoria.

## Isolamento

A aplicação acessa o PostgreSQL pelo servidor. Cada consulta de negócio roda em uma transação com papel e identidade definidos a partir da sessão verificada. RLS e privilégios explícitos controlam as tabelas. As relações de negócio usam chaves compostas com `organization_id` para rejeitar referências cruzadas entre lojas. Consultas de relatório executam com os privilégios da sessão. Funções transacionais validam a organização, o papel e o estado do registro no banco. O papel de serviço tem privilégios específicos para integrações, processamento em segundo plano e o portal. Credenciais administrativas são usadas somente nas migrações.

## Critérios financeiros

Faturamento soma vendas concluídas no intervalo de datas. O dashboard agrupa parcelas das vendas desse intervalo. Uma parcela pendente com vencimento anterior à data de São Paulo integra o atraso. Confirmação e disponibilidade financeira são estados distintos. O valor disponível considera a data de disponibilização e o valor líquido informado pelo provedor. O comprovante do PDV tem natureza comercial.
