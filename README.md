# Fórmula CLT 2027

Sistema independente para acompanhamento do campeonato de kart Fórmula CLT — temporada 2027.

## Tecnologias
- React + TypeScript + Vite
- CSS responsivo
- Preparado para integração futura com Supabase

## Rodar localmente
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Publicação no GitHub Pages
O projeto usa base `/Formula-CLT-2027/` no Vite. O workflow de deploy será adicionado após a primeira validação da estrutura.

## Dados e administração
A primeira versão é uma interface inicial com dados demonstrativos/pendentes de cadastro. Não há autenticação administrativa nem banco conectado nesta etapa. Credenciais nunca devem ser colocadas no frontend. A próxima fase adicionará Supabase Auth, políticas RLS e tabelas compartilhadas antes de habilitar operações administrativas.

## Identidade
Painel escuro inspirado no automobilismo, com vermelho, branco e tipografia condensada.