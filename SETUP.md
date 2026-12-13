# Cloudflare Pages + Supabase sem login no app

O app não usa login ou cadastro do Supabase. Os dados ficam compartilhados por quem acessar o mesmo site. Proteja o site e as funções com Cloudflare Access; sem essa proteção, qualquer pessoa que encontrar o endereço da API pode ler e alterar os dados compartilhados.

## 1. Preparar o banco

1. Crie ou use um projeto no Supabase.
2. No **SQL Editor**, execute [`supabase/schema.sql`](./supabase/schema.sql). O script cria também `receitas` e `receita_ingredientes`, usadas para salvar receitas e seus ingredientes. As tabelas não têm `user_id` nem políticas por usuário: o RLS fica habilitado e somente a função do servidor recebe acesso.
3. Separe as credenciais do projeto:
   - `SUPABASE_URL`: URL do projeto, em **Project Settings → API**.
   - `SUPABASE_SERVICE_ROLE_KEY`: chave secreta de servidor em **Project Settings → API Keys**. Nunca coloque essa chave no HTML, no GitHub ou em uma variável pública do frontend.

Se você já executou o schema anterior, faça backup antes: o script remove a coluna `user_id` e transforma os dados existentes em um conjunto compartilhado no site.

Se o site já estava conectado ao Supabase, execute novamente o `supabase/schema.sql` atualizado antes de publicar a versão com receitas. Ele adiciona as tabelas/coluna de receitas e atualiza `save_app_state`; os registros existentes são mantidos durante essa atualização.

Para sincronizar os nomes e a ordem das refeições entre dispositivos, execute também a versão atualizada do `supabase/schema.sql`. Ela adiciona a tabela `app_config` e atualiza `save_app_state`; não é preciso alterar manualmente a tabela `refeicoes`.

Se a função retornar `Could not find the function public.save_app_state(p_payload) in the schema cache`, execute o schema atualizado no SQL Editor do Supabase. O script termina notificando o PostgREST para recarregar o cache. Se necessário, execute também `notify pgrst, 'reload schema';` após o script.

## 2. Publicar no Cloudflare Pages

1. Crie um projeto Pages conectado a este repositório.
2. Configure **Framework preset** como `None`, deixe **Build command** vazio e defina **Build output directory** como `.` (a raiz do repositório). Em **Settings → Functions**, defina a compatibility date como `2026-12-13`.
3. Em **Settings → Variables and Secrets**, adicione `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` para os ambientes Production e Preview. Marque a chave de serviço como secret. Se estiver migrando do Netlify, use a URL do projeto mostrada pelo Supabase e copie a chave secreta atual para o Cloudflare.
4. Configure uma aplicação Cloudflare Access para proteger os domínios de produção e preview, liberando somente as pessoas autorizadas.
5. Faça o deploy. A função em `functions/api/cloud-data.js` disponibiliza `/api/cloud-data`; o navegador usa esse caminho no mesmo domínio, e somente a função do servidor acessa o Supabase com a chave secreta.

Teste `https://SEU_SITE/api/cloud-data` depois de autenticar pelo Cloudflare Access. A resposta contém os dados compartilhados do app; não deixe esse endpoint público.

## 3. Rodar localmente

Instale as dependências, copie `.dev.vars.example` para `.dev.vars` e preencha as credenciais do Supabase. Depois rode:

```sh
npm install
npm run dev
```

Abra `http://localhost:8888`. O arquivo `.dev.vars` é ignorado pelo Git; nunca o envie ao repositório.
