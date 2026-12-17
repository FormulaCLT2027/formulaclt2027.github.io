# Fórmula CLT 2027

Sistema independente para acompanhamento do campeonato de kart Fórmula CLT — temporada 2027.

## Tecnologias
- React + TypeScript + Vite
- Supabase (Postgres + Auth + Row Level Security)
- GitHub Actions para publicação no GitHub Pages

## Rodar localmente
```bash
npm install
cp .env.example .env
npm run dev
```

Sem as variáveis do Supabase, o site abre em modo de configuração, sem persistir alterações. Para dados compartilhados, configure as variáveis abaixo.

## Configurar o banco Supabase
1. Crie um projeto em https://supabase.com/dashboard.
2. Abra o SQL Editor e execute o arquivo `supabase/001_formulaclt_cloud.sql`.
3. Em Project Settings → API, copie Project URL e a chave publishable/anon para `.env`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. No Supabase, abra Authentication → Users e crie o usuário que será o administrador.
5. Copie o UUID desse usuário e execute no SQL Editor (substitua pelo UUID real):
   ```sql
   insert into private.admin_users (user_id)
   values ('UUID-DO-USUARIO-ADMIN');
   ```
6. Qualquer visitante pode consultar os dados públicos. Somente usuários com registro em `admin_users` podem cadastrar, editar ou excluir informações. As políticas RLS do banco fazem essa validação.

## Publicar
1. No GitHub, abra Settings → Pages.
2. Em Build and deployment, selecione **GitHub Actions** como Source.
3. O workflow `.github/workflows/deploy.yml` publica automaticamente a cada push na branch `main`.
4. Configure as variáveis do Supabase também em Settings → Secrets and variables → Actions → Variables com os nomes acima. Se as variáveis forem adicionadas depois, faça um novo commit para disparar outro deploy.

Endereço esperado: https://bolelliph-star.github.io/Formula-CLT-2027/

## Modelo inicial
- `teams`: equipes e cor de identificação.
- `drivers`: pilotos, número de kart, equipe e pontuação.
- `rounds`: as 12 etapas, com data, local e situação.
- `admin_users`: UUIDs dos usuários autorizados a administrar.

A pontuação aparece no ranking, mas o cálculo automático de resultados não está implementado: os critérios oficiais ainda precisam ser confirmados pela organização. Até lá, a pontuação é mantida pela administração.

## Segurança
A chave pública do Supabase pode ser usada no frontend quando RLS está corretamente configurado. Nunca coloque a chave `service_role`, senhas ou tokens privados no código do site.


## Status da publicação
A publicação é feita automaticamente pela GitHub Action quando há um novo push na branch `main`. Em Settings → Pages, a origem deve estar configurada como **GitHub Actions**.
