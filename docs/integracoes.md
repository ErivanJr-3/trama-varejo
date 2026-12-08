# Configuração das integrações

Cada loja configura a sua conta de cobrança. Separe o banco, a Vercel, as chaves, os provedores e as origens entre homologação e produção. Na homologação, use apenas a conta Sandbox do Asaas e destinatários de teste cadastrados na Meta.

## Preparação

Configure `APP_URL` com a origem HTTPS do ambiente. Gere `INTEGRATION_ENCRYPTION_KEY` com 32 bytes aleatórios em Base64 e preserve o valor no cofre do ambiente. A aplicação usa essa chave para decifrar as credenciais por organização. A troca exige um procedimento de recifragem. Configure `CRON_SECRET` com um valor independente de pelo menos 32 caracteres. Guarde a conexão PostgreSQL da aplicação e os segredos de integração como variáveis privadas.

## Asaas

1. Na loja, entre em **Integrações** como proprietário e escolha **Sandbox**.
2. Informe a chave Sandbox e um token de webhook. O teste de conexão consulta a carteira da conta.
3. No painel Asaas Sandbox, cadastre o endereço mostrado na Trama e o mesmo token. Assine os eventos de cobrança usados na conciliação.
4. Cadastre um cliente de teste com documento aceito pelo provedor. Registre uma venda por boleto e agende a emissão de uma parcela na tela de boletos.
5. Verifique a emissão e o link oficial. Faça as mudanças de estado permitidas pelo Sandbox e acompanhe a chegada dos eventos, a conciliação, a disponibilidade e o cancelamento dos lembretes.
6. Em caso de timeout na criação, revise o estado da cobrança e a referência externa. A fila procura registros existentes antes de criar e coloca em revisão as criações com resposta incerta.

Cada parcela é emitida como boleto individual. Recorrência, renegociação, juros, multa e estorno externo são requisitos posteriores. Operadores devem conciliar cancelamentos e estornos já emitidos no próprio provedor.

[Documentação do Asaas](https://docs.asaas.com/)

## WhatsApp Business Cloud API

1. Configure `WHATSAPP_GRAPH_VERSION` com a versão habilitada no aplicativo Meta.
2. Em **Integrações**, informe o ID da conta WhatsApp Business, o ID do número, um token válido, o segredo do aplicativo e o token de verificação. A conexão consulta o número comercial.
3. No aplicativo Meta, cadastre o endereço indicado como webhook, use o token de verificação e assine o campo de mensagens.
4. Em **Automações**, configure os modelos aprovados e as etapas desejadas. Use as variáveis na ordem prevista pelas mensagens e confirme o consentimento do destinatário.
5. Habilite `ENABLE_WHATSAPP_SEND=true` somente no ambiente preparado para envio de teste. Valide os estados de envio e entrega com a conta de teste antes de aprovar qualquer uso comercial.

A fila verifica consentimento, janela de envio e estado atual do boleto antes de enviar. O provedor confirma recebimento, entrega ou leitura pelos eventos assinados. Uma resposta incerta requer revisão para evitar duplicações.

[Documentação da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)

## Agendamento

Programe `GET /api/jobs/process` com cabeçalho `Authorization: Bearer <CRON_SECRET>` em um agendador autorizado a acessar o ambiente. Use um intervalo de 1 a 5 minutos, conforme volume e limites do plano. O endpoint processa um lote pequeno por chamada. A execução é retomada a partir do estado no PostgreSQL. Em prévia protegida, use um mecanismo de autenticação Vercel compatível com webhooks e agendador antes de testar entregas externas.

Acompanhe tarefas em estado de falha e em revisão. Antes de reprocessar uma operação ambígua, consulte o registro oficial do provedor e confira o identificador externo.
