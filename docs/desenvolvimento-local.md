# Supabase local com menos serviços

Use esta opção em ambientes com espaço limitado para o Supabase CLI completo. Ela usa PostgreSQL 17, Supabase Auth e PostgREST em Docker. A API só escuta em loopback. A verificação por e-mail é automática nessa instância. Use o Supabase CLI e o capturador de e-mails para testar confirmação e recuperação de senha.

A instalação requer Bash, Docker em execução, Node.js 24, cURL e OpenSSL. Execute na raiz do projeto.

```sh
npm ci
bash scripts/local-supabase.sh up
bash scripts/local-supabase.sh seed
npm run dev
```

O comando `up` aplica as migrações e gera as credenciais locais em `.env.local`. O script preserva outros valores do arquivo e recusa substituir uma configuração do Supabase que não gerencia. Para apontar o script a outro arquivo, defina `TRAMA_SUPABASE_ENV_FILE` e disponibilize as variáveis desse arquivo ao Next.js.

O comando opcional `seed` carrega uma loja sintética e configura a entrada por **Explorar demonstração** em `/entrar`. A senha é gerada localmente. Use a demonstração para testar vendas, estoque e portal sem dados reais. Cadastros e operações da demonstração permanecem no banco local entre reinicializações.

- Rode `bash scripts/local-supabase.sh migrate` depois de adicionar migrações.
- Rode `bash scripts/local-supabase.sh stop` para parar os serviços. Os dados permanecem no volume Docker.
- Por padrão, a API usa a porta 54321, o Auth usa a 55411 e o PostgREST usa a 55412. Para rodar outra instância, mantenha os mesmos valores de `TRAMA_SUPABASE_STATE_DIR`, `TRAMA_SUPABASE_PORT`, `TRAMA_SUPABASE_AUTH_PORT` e `TRAMA_SUPABASE_REST_PORT` em todos os comandos dessa instância.
- Mantenha `.supabase-slim/` e `.env.local` fora do versionamento. Gere as credenciais de hospedagem no Supabase e na Vercel.
