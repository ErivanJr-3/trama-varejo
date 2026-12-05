# Publicação e homologação

## Ambientes

1. Crie projetos Supabase dedicados à homologação e à produção. Em cada um, configure a origem da aplicação em **Auth → URL Configuration**, restrinja URLs de redirecionamento e configure SMTP.
2. Aplique migrações em homologação a partir da mesma revisão da aplicação. Revise `supabase db push --dry-run` e execute `supabase db push`. Mantenha o seed de demonstração no desenvolvimento.
3. Crie o projeto Next.js na Vercel, conecte o repositório GitHub e selecione Node.js 24. Cadastre as variáveis de `.env.example` nos ambientes correspondentes. Proteja o acesso à homologação.
4. Execute e revise a CI, valide os fluxos abaixo e confira os registros de erro. Prepare o release de produção com aprovação e rollback documentado. Mantenha operações dos provedores desativadas até homologar os testes reais de Sandbox.
5. Antes de liberar cadastro aberto, publique a versão jurídica revisada dos termos e da política, com a identificação do controlador, o canal de direitos e os prazos de retenção.

## Segurança

- [ ] Validar segredos e escopos por ambiente. A chave de servidor, a chave de criptografia e os tokens dos provedores permanecem no servidor.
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

Registre o SHA liberado, projeto Supabase, versão das migrações e implantação Vercel. Monitore falhas da aplicação, filas em revisão, eventos com atraso e diferenças de conciliação. Em incidente, interrompa o agendador e os envios, preserve registros e determine o alcance da falha. Para reverter apenas a aplicação, use uma implantação Vercel compatível com o esquema aplicado. Para recuperar o banco, restaure em instância isolada, verifique integridade e compare operações financeiras antes da troca do tráfego.

## Limitações desta versão

A aplicação implementa os módulos principais para piloto. A integração real com as APIs externas depende de credenciais e testes do usuário no Sandbox. A confirmação de disponibilidade e os pagamentos de despesas dependem dos registros e dos provedores descritos no manual.

O painel de administração gerencia organizações, planos e avaliações de piloto. A cobrança recorrente da assinatura, limites por plano, prazos automáticos de retenção, atendimento por tickets e preço configurável na página pública permanecem em evolução. Também faltam o fluxo completo de troca e devolução parcial, múltiplas unidades, reservas, comissão de vendedores, renegociação de débitos, integrações fiscais, importação de planilhas e relatórios completos em Excel e PDF. Exames de carga, acessibilidade integral, restauração real de backups e revisão jurídica são etapas de entrada em produção.
