# Configuração do Netlify + Supabase

## 1. Preparar o banco

1. Crie um projeto no Supabase.
2. No **SQL Editor**, execute [`supabase/schema.sql`](./supabase/schema.sql). O script cria as tabelas usadas pelo app e ativa políticas RLS para que cada conta só acesse os próprios dados.
3. Em **Authentication → URL Configuration**, defina a URL do site publicado como **Site URL** e adicione também `http://localhost:8888/**` em **Redirect URLs**. Inclua o domínio Netlify em Redirect URLs se for diferente do Site URL.
4. Em **Project Settings → API Keys**, copie a **Project URL** e a **Publishable key**. Não use a Secret key nem `service_role`.

## 2. Publicar no Netlify

1. Importe este projeto no Netlify a partir do repositório Git.
2. Em **Site configuration → Environment variables**, crie:
   - `SUPABASE_URL`: a Project URL do Supabase.
   - `SUPABASE_PUBLISHABLE_KEY`: a Publishable key do Supabase.
3. Faça um novo deploy para que a função do Netlify receba as variáveis.

O `netlify.toml` já configura a pasta publicada, `index.html` na raiz e `netlify/functions` para as funções. A função `/.netlify/functions/supabase-config` entrega ao navegador somente a URL e a chave publicável; não coloque chaves secretas no frontend ou nas variáveis usadas por essa função.

## 3. Rodar localmente

Instale as dependências com `npm install`, copie `.env.example` para `.env` e preencha as mesmas duas variáveis do projeto Supabase. Depois rode:

```sh
npm run dev
```

Abra `http://localhost:8888`. O arquivo `.env` é ignorado pelo Git; nunca o envie ao repositório.

## 4. Primeiro acesso

Abra o site, crie uma conta e confirme o e-mail caso a confirmação esteja habilitada no Supabase. Depois entre com essa conta. Se as variáveis ainda não estiverem configuradas ou a função não estiver implantada, a tela de login mostrará um erro de configuração.
