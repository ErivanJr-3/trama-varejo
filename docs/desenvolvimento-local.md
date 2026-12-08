# PostgreSQL e e-mails locais

A Trama usa PostgreSQL 17 e Better Auth. O Docker Compose inicia o banco e o Mailpit em loopback. O Mailpit recebe os links de confirmação de cadastro, convite e recuperação de senha.

1. Instale as dependências com `npm ci --legacy-peer-deps`.
2. Copie `.env.example` para `.env.local`.
3. Gere três valores distintos com `openssl rand -hex 32` e use-os para `POSTGRES_PASSWORD`, `TRAMA_RUNTIME_PASSWORD` e `BETTER_AUTH_SECRET`.
4. Configure `DATABASE_ADMIN_URL` como `postgresql://postgres:<POSTGRES_PASSWORD>@127.0.0.1:55432/postgres` e `DATABASE_URL` como `postgresql://trama_runtime:<TRAMA_RUNTIME_PASSWORD>@127.0.0.1:55432/postgres`. Substitua os marcadores pelos respectivos valores.
5. Execute os comandos abaixo.

```sh
docker compose --env-file .env.local up -d --wait
npm run db:migrate -- --provision-runtime
npm run dev
```

Abra a aplicação em `http://127.0.0.1:3000`, crie uma conta e confirme pelo Mailpit em `http://127.0.0.1:8025`. Após entrar, defina o nome da loja. Para parar os serviços, execute `docker compose --env-file .env.local down`. O volume guarda os dados entre reinicializações.

## Testes e demonstração

Para rodar `npm run db:test`, instale o pgTAP no banco local de teste.

```sh
docker compose --env-file .env.local exec -T -u root postgres sh -ec 'apt-get update -qq && apt-get install -y --no-install-recommends postgresql-17-pgtap'
npm run db:test
```

A demonstração sintética é opcional. Defina `TRAMA_DEMO_EMAIL=marina@example.test` e uma nova senha aleatória em `TRAMA_DEMO_PASSWORD`. Execute `npm run db:seed` e reinicie a aplicação. Use **Explorar demonstração** na página de login. O script aceita somente banco local e o botão é desativado na Vercel.
