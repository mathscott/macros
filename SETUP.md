# Netlify + Supabase sem login no app

O app não usa mais login ou cadastro do Supabase. Os dados ficam compartilhados por quem acessar o mesmo site; proteja o site inteiro com o controle de acesso/senha do Netlify.

## 1. Preparar o banco

1. Crie um projeto no Supabase.
2. No **SQL Editor**, execute [`supabase/schema.sql`](./supabase/schema.sql). O script cria também `receitas` e `receita_ingredientes`, usadas para salvar receitas e seus ingredientes. As tabelas não têm `user_id` nem políticas por usuário: o RLS fica habilitado e somente a função do servidor recebe acesso.
3. Use as variáveis criadas pela extensão do Netlify:
   - `SUPABASE_DATABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`

   A função usa a primeira para identificar o projeto e a segunda para autenticar as chamadas ao Supabase. A chave service_role é secreta; nunca a coloque no HTML, no GitHub ou em uma variável pública do frontend.

Se você já executou o schema anterior, faça backup antes: o novo script remove a coluna `user_id` e transforma os dados existentes em um conjunto compartilhado no site.

Se o site já estava conectado ao Supabase, execute novamente o `supabase/schema.sql` atualizado no SQL Editor antes de publicar a versão com receitas. Ele adiciona as tabelas/coluna de receitas e atualiza `save_app_state`; os registros existentes são mantidos durante essa atualização.

Para sincronizar os nomes e a ordem das refeições entre dispositivos, execute também a versão atualizada do `supabase/schema.sql`. Ela adiciona a tabela `app_config` e atualiza `save_app_state`; não é preciso alterar manualmente a tabela `refeicoes`.

Se a função retornar `Could not find the function public.save_app_state(p_payload) in the schema cache`, execute o schema atualizado no SQL Editor do Supabase. O script termina notificando o PostgREST para recarregar o cache. Se necessário, execute também `notify pgrst, 'reload schema';` após o script.

## 2. Publicar no Netlify

1. Importe este projeto no Netlify a partir do repositório Git.
2. Ative a proteção de acesso/senha do site no Netlify. Um repositório privado, por si só, não torna o site nem as funções privadas.
3. Em **Site configuration → Environment variables**, confirme que `SUPABASE_DATABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` estão disponíveis para as funções.
4. Faça um novo deploy para que a função do Netlify receba as variáveis.

O `netlify.toml` já configura a pasta publicada e `netlify/functions`. O navegador conversa com `/.netlify/functions/cloud-data`; somente essa função usa a chave service_role para acessar o banco.

Depois do deploy, teste `https://SEU_SITE/.netlify/functions/cloud-data` em uma janela anônima. O Netlify deve exigir a mesma autenticação de acesso do site; se o endereço retornar os dados em JSON sem pedir acesso, não deixe a função publicada até restringir esse endpoint.

## 3. Rodar localmente

Instale as dependências com `npm install`, copie `.env.example` para `.env` e cole os valores correspondentes às variáveis criadas pela extensão. Depois rode:

```sh
npm run dev
```

Abra `http://localhost:8888`. O arquivo `.env` é ignorado pelo Git; nunca o envie ao repositório.
