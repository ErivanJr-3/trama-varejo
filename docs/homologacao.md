# Publicação e homologação

## Ambientes

1. Crie um projeto PostgreSQL dedicado na Neon. Para integração pela Vercel, use o projeto `trama-varejo` e deixe a autenticação gerenciada do Neon desativada.
2. Em um terminal autorizado, defina `DATABASE_ADMIN_URL` com a conexão direta do proprietário do banco. Gere a senha de `TRAMA_RUNTIME_PASSWORD` com `openssl rand -hex 32` e execute `npm run db:migrate -- --provision-runtime`. O comando registra o checksum de cada arquivo e aplica cada migração em uma transação. Para atualizações futuras, use `npm run db:migrate`.
3. Configure `DATABASE_URL` no ambiente Production da Vercel com a conexão **da role trama_runtime**. Use o endereço pooled da Neon com TLS. A URL de administrador e a senha usada para provisionar a role ficam no processo de migração. Uma URL criada automaticamente pela integração pode apontar para o proprietário do banco e precisa ser substituída pela URL da aplicação.
4. Na Vercel, indique a origem de produção em `APP_URL` e use um valor aleatório independente com pelo menos 32 caracteres em `BETTER_AUTH_SECRET`. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER` e `SMTP_PASSWORD` com um remetente verificado. Guarde a URL do banco, a chave de sessão e a senha SMTP como variáveis sensíveis.
5. Use a mesma revisão verificada pelo GitHub Actions no ambiente de homologação. Confirme a chegada dos e-mails, o login de uma conta externa, a criação da loja e a recuperação de senha. Depois publique o domínio de produção na Vercel.
6. Antes de liberar cadastro aberto, publique os termos e a política revisados, incluindo identificação do controlador, canal de direitos e retenção. Revise também os limites e termos do plano de hospedagem para o tipo de operação.

As tabelas de autenticação são criadas no novo banco. A base de demonstração tem seed próprio e fica fora da produção. Contas e registros de instalações anteriores precisam de um plano de migração separado.

## Segurança

- [ ] Validar segredos e escopos por ambiente. A URL PostgreSQL, a chave de sessão, a chave de criptografia e os tokens dos provedores permanecem no servidor.
- [ ] Revalidar RLS e papéis em banco recém-migrado e com dados representativos. Testar o cruzamento de organizações em leitura, mutação, exportação e portal.
- [ ] Conferir SMTP, MFA, expiração de sessão, recuperação e revogação de colaboradores. Configurar limites de Auth e proteção adicional para cadastros públicos.
- [ ] Revisar os headers HTTPS, CSP, CSRF e o acesso das rotas administrativas. A CSP atual permite os scripts inline necessários à renderização do Next.js. Avaliar a adoção de nonce ou hash antes da produção.
- [ ] Confirmar mascaramento de dados autorizado, remoção de tokens de URLs dos logs, política de retenção e processo LGPD.
- [ ] Revisar dependências e alertas de segurança, políticas de acesso, trilhas de auditoria e procedimentos de rotação.

## Fluxos de homologação

- [ ] Cadastrar e confirmar uma conta, ativar MFA, recuperar senha, convidar e desativar um funcionário.
- [ ] Cadastrar cliente e variação, registrar venda, filtrar/exportar relatório, cancelar e conciliar estoque e recebíveis.
- [ ] Confirmar um pedido de compra duas vezes e conferir que estoque e despesa receberam um único lançamento.
- [ ] Reutilizar ou alterar um link do portal e verificar a negativa de acesso.
- [ ] Emitir boleto no Asaas Sandbox e conciliar cenários de pagamento, atraso, cancelamento, timeout e eventos fora de ordem.
- [ ] Enviar uma mensagem de teste via modelo aprovado e verificar entrega, duplicidade, consentimento, descadastramento e cancelamento após pagamento.
- [ ] Testar indisponibilidade temporária do banco e dos provedores, latência, volume de importação e rotas em celular.
- [ ] Restaurar backup em projeto separado. Execução de backup e recuperação depende do plano escolhido e das ferramentas do provedor.

## Monitoramento e recuperação

Registre o SHA liberado, projeto PostgreSQL, versão das migrações e implantação Vercel. Monitore falhas da aplicação, filas em revisão, eventos com atraso e diferenças de conciliação. Em incidente, interrompa o agendador e os envios, preserve registros e determine o alcance da falha. Para reverter apenas a aplicação, use uma implantação Vercel compatível com o esquema aplicado. Para recuperar o banco, restaure em instância isolada, verifique integridade e compare operações financeiras antes da troca do tráfego.

## Limitações desta versão

A aplicação implementa os módulos principais para piloto. A integração real com as APIs externas depende de credenciais e testes do usuário no Sandbox. A confirmação de disponibilidade e os pagamentos de despesas dependem dos registros e dos provedores descritos no manual.

O painel de administração gerencia organizações, planos e avaliações de piloto. A cobrança recorrente da assinatura, limites por plano, prazos automáticos de retenção, atendimento por tickets e preço configurável na página pública permanecem em evolução. Também faltam o fluxo completo de troca e devolução parcial, múltiplas unidades, reservas, comissão de vendedores, renegociação de débitos, integrações fiscais, importação de planilhas e relatórios completos em Excel e PDF. Exames de carga, acessibilidade integral, restauração real de backups e revisão jurídica são etapas de entrada em produção.
