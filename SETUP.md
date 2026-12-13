# Cloudflare Pages + Supabase sem login no app

O app não usa login ou cadastro do Supabase. Os dados ficam compartilhados por quem acessar o mesmo site. Proteja o site e as funções com Cloudflare Access; sem essa proteção, qualquer pessoa que encontrar o endereço da API pode ler e alterar os dados compartilhados.

## 1. Preparar o banco

1. Crie ou use um projeto no Supabase.
2. No **SQL Editor**, execute [`supabase/schema.sql`](./supabase/schema.sql). O script cria também `receitas` e `receita_ingredientes`, usadas para salvar receitas e seus ingredientes. As tabelas não têm `user_id` nem políticas por usuário: o RLS fica habilitado e somente a função do servidor recebe acesso.
3. Separe as credenciais do projeto:
   - `SUPABASE_URL`: URL do projeto, em **Project Settings → API**.
   - `SUPABASE_SERVICE_ROLE_KEY`: chave secreta de servidor em **Project Settings → API Keys** (`sb_secret_...` ou a chave JWT legada `service_role`). Nunca coloque essa chave no HTML, no GitHub ou em uma variável pública do frontend.

Se você já executou o schema anterior, faça backup antes: o script remove a coluna `user_id` e transforma os dados existentes em um conjunto compartilhado no site.

Se o site já estava conectado ao Supabase, execute novamente o `supabase/schema.sql` atualizado antes de publicar a versão com receitas. Ele adiciona as tabelas/coluna de receitas e atualiza `save_app_state`; os registros existentes são mantidos durante essa atualização.

Para sincronizar os nomes e a ordem das refeições entre dispositivos, execute também a versão atualizada do `supabase/schema.sql`. Ela adiciona a tabela `app_config` e atualiza `save_app_state`; não é preciso alterar manualmente a tabela `refeicoes`.

Se a função retornar `Could not find the function public.save_app_state(p_payload) in the schema cache`, execute o schema atualizado no SQL Editor do Supabase. O script termina notificando o PostgREST para recarregar o cache. Se necessário, execute também `notify pgrst, 'reload schema';` após o script.

Se `/api/cloud-data` retornar `permission denied for table app_config`, `refeicoes` ou outra tabela, conceda acesso a todas as tabelas usadas pelo app no SQL Editor do mesmo projeto Supabase configurado localmente:

```sql
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.alimentos, public.dias, public.refeicoes, public.consumo,
  public.receitas, public.receita_ingredientes, public.app_config
  to service_role;
```

Confirme também que `.dev.vars` contém `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` do mesmo projeto. Use uma chave `sb_secret_...` ou a JWT legada `service_role`, nunca a chave `anon`/publishable. A função envia chaves `sb_secret_...` apenas em `apikey` e mantém `Authorization: Bearer` para JWTs legadas. Reinicie `npm run dev` após alterar `.dev.vars`; não compartilhe nem cole a chave em mensagens.

## 2. Publicar no Cloudflare Pages

O repositório usa **Pages Functions** (`functions/api/cloud-data.js`). Crie um projeto do tipo **Workers & Pages → Pages → Connect to Git** — não um Worker com um comando de deploy `wrangler deploy`.

1. Configure **Framework preset** como `None`, deixe **Build command** vazio e defina **Build output directory** como `.` (a raiz do repositório). Não configure um deploy command; o Pages publica o diretório e compila as Pages Functions automaticamente.
2. Em **Settings → Variables and Secrets**, adicione `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` para os ambientes Production e Preview. Marque a chave de serviço como secret. Se estiver migrando do Netlify, use a URL do projeto mostrada pelo Supabase e copie a chave secreta atual para o Cloudflare.
3. Configure uma aplicação Cloudflare Access para proteger os domínios de produção e preview, liberando somente as pessoas autorizadas.
4. Faça o deploy. A função em `functions/api/cloud-data.js` disponibiliza `/api/cloud-data`; o navegador usa esse caminho no mesmo domínio, e somente a função do servidor acessa o Supabase com a chave secreta.

Se o log mostrar `Executing user deploy command: npx wrangler deploy`, o projeto está usando o fluxo de deploy de **Workers**, não o fluxo Git de **Pages**. Crie/conecte um projeto Pages e use as configurações acima; não tente resolver removendo ou movendo `functions/`, pois ela contém a API do app.

Teste `https://SEU_SITE/api/cloud-data` depois de autenticar pelo Cloudflare Access. A resposta contém os dados compartilhados do app; não deixe esse endpoint público.

## 3. Rodar localmente

Instale as dependências, copie `.dev.vars.example` para `.dev.vars` e preencha as credenciais do Supabase. Depois rode:

```sh
npm install
npm run dev
```

Abra `http://localhost:8888`. O arquivo `.dev.vars` é ignorado pelo Git; nunca o envie ao repositório.
