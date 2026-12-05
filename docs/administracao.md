# Administração da Trama

O acesso a `/admin-plataforma` requer uma conta confirmada, uma sessão ativa em AAL2, um autenticador TOTP verificado e uma entrada na lista de administradores do banco. Cada alteração de status ou plano registra o autor, horário e justificativa. O painel mostra os dados cadastrais das organizações e a configuração de planos. A lista de administradores é gerenciada pelo operador responsável pelo banco.

## Habilitar um operador

1. Crie uma conta individual dedicada, confirme o e-mail e ative o TOTP em **Configurações → Segurança da conta**. Use uma organização interna para essa configuração.
2. No projeto correto, identifique o UUID dessa conta em **Authentication → Users**.
3. Com acesso administrativo legítimo ao PostgreSQL, inclua o UUID na lista. Use a instrução parametrizada abaixo em `psql`, passando `operator_id` como variável.

```sql
insert into app_private.platform_admins (user_id)
values (:'operator_id'::uuid)
on conflict do nothing;
```

Após entrar com MFA, o operador pode visitar `/admin-plataforma`. A remoção da linha torna as operações globais indisponíveis imediatamente. A participação em cada loja é decidida pelas permissões da organização.

A tabela de planos contém os dados de referência e a duração do teste. Lojas novas começam no plano Piloto. Proprietários consultam a atribuição pelo caminho `/assinatura`. A avaliação permanece informativa e a cobrança recorrente do SaaS depende de integração futura.
