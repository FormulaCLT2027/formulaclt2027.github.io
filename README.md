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

O projeto já está ligado ao Supabase da Fórmula CLT. A URL e a chave **publishable** pública do projeto estão configuradas em `src/lib/supabase.ts`. As variáveis do arquivo `.env` são apenas sobrescritas opcionais para desenvolvimento.

## Banco de dados
As migrações aplicadas estão versionadas em `supabase/`:
- `001_formulaclt_cloud.sql`: tabelas, RLS inicial, função de autorização e 12 etapas.
- `002_split_admin_write_policies.sql`: separa a leitura pública das operações administrativas.
- `003_team_brand_assets.sql`: adiciona imagens das escuderias e armazenamento público com envio protegido para administradores.
- `004_driver_portrait_images.sql`: adiciona retratos dos pilotos e armazenamento público com envio protegido para administradores.
- `005_fan_engagement.sql` e `006_fan_comments.sql`: curtidas, favoritos e comentários da torcida.
- `007_team_mini_icons.sql`: emblemas compactos separados das imagens principais das escuderias.
- `008_interactive_circuit_maps.sql`: mapas por etapa e marcações compartilhadas do circuito.
- `009_circuit_pilot_access_codes.sql`: códigos individuais para liberar as contribuições dos pilotos.
- `010_pilot_public_profiles.sql`: campos editáveis do perfil público do piloto, protegidos pelo código individual.
- `011_laptime_race_analytics.sql`: importação administrativa de PDFs LapTime, resultados por etapa e leitura pública do gráfico de desempenho.
- `012_pilot_profile_photo_upload.sql` e `013_pilot_photo_url_validation.sql`: troca de foto pelo próprio piloto autenticado por código, com validação e limite de frequência.

## Primeiro administrador
1. No Supabase, abra Authentication → Users.
2. Crie um usuário com o e-mail que será usado para entrar no painel administrativo.
3. Copie o UUID desse usuário.
4. Execute no SQL Editor, substituindo pelo UUID real:
   ```sql
   insert into private.admin_users (user_id)
   values ('UUID-DO-USUARIO-ADMIN');
   ```
5. No site, abra **Área administrativa** e entre com esse e-mail e senha.

Apenas usuários listados em `private.admin_users` podem inserir, alterar ou remover pilotos, equipes e etapas. Visitantes podem ler a classificação e o calendário. O próprio banco aplica essas regras com RLS.

## Publicação
1. Em Settings → Pages, a origem deve estar como **GitHub Actions**.
2. O workflow `.github/workflows/deploy.yml` compila e publica automaticamente a cada push na branch `main`.

Endereço: https://bolelliph-star.github.io/Formula-CLT-2027/

## Modelo de dados
- `public.teams`: equipes, cor de identificação e URL da imagem da escuderia.

Na aba **Equipes**, o administrador pode enviar ou trocar a imagem de cada escuderia (PNG, JPG ou WEBP, até 5 MB). As imagens ficam no Supabase Storage e aparecem publicamente nos cartões das equipes.

Na aba **Pilotos**, o administrador também pode enviar ou trocar a foto de cada piloto (PNG, JPG ou WEBP, até 5 MB). Os retratos aparecem nos cartões dos participantes e em miniaturas na classificação.
- `public.drivers`: pilotos, número de kart, equipe, pontos e vitórias.
- `public.rounds`: as 12 etapas, com data, local e situação.
- `private.admin_users`: UUIDs dos usuários autorizados a administrar; não é exposta ao Data API público.

A pontuação aparece no ranking, mas o cálculo automático de resultados ainda não foi implementado: os critérios oficiais precisam ser confirmados pela organização. Até lá, a pontuação é informada pela administração.

## Segurança
A chave `sb_publishable_...` pode estar no frontend quando RLS está corretamente configurado. Nunca coloque a chave `service_role`, uma chave `sb_secret_...`, senhas ou tokens privados no código do site.


## Participação da torcida

A aba **Torcida** permite curtir e favoritar pilotos e publicar comentários associados a um piloto. Os comentários públicos exibem o nome informado pelo visitante, são limitados a 400 caracteres e têm intervalo mínimo de 30 segundos por identificador de navegador. A validação exige formato de nome e sobrenome, rejeita números e termos genéricos, mas não confirma a identidade civil do visitante. A administração pode excluir comentários pela própria aba.

A migração \`supabase/006_fan_comments.sql\` cria a estrutura de comentários, limites de publicação e as permissões RLS. A tabela de limites e os identificadores dos visitantes ficam no schema privado; o público tem leitura dos comentários e publica somente pela função RPC validada.


## Circuitos interativos

A aba **Etapas & Circuitos** exibe o mapa de cada kartódromo associado à etapa. A administração pode publicar/trocar o mapa, desenhar o traçado e remover marcações. O público pode consultar o mapa e os registros, mas não tem permissão de inserção direta.

Pilotos recebem um código individual configurado pela administração na área **Configurar acesso dos pilotos**. A administração pode gerar ou redefinir o código e deve compartilhá-lo privadamente com o respectivo piloto. O banco guarda somente um hash bcrypt do código; o envio de cada marcação valida o código no servidor. Sem um código válido, a função RPC recusa a gravação.

As marcações incluem incidentes, picos de velocidade informados manualmente, ultrapassagens, pontos de frenagem e referências de curva. As contribuições aparecem publicamente, com atualização automática periódica. Elas são anotações dos participantes, não telemetria medida pelo kartódromo.


## Área do Piloto e perfis públicos

A navegação mostra o estado **PÚBLICO** para visitantes e **PILOTO** após autenticação com o código individual. A mesma credencial gerenciada pela organização libera a Área do Piloto e as contribuições no circuito.

Na Área do Piloto, cada participante pode alterar seu apelido público, biografia e usuário do Instagram. Essas informações aparecem nos cartões públicos e na identificação da classificação. Nome oficial, número do kart, escuderia, pontuação, vitórias e foto permanecem sob controle da administração.

A migração `supabase/010_pilot_public_profiles.sql` adiciona os campos públicos e uma função RPC protegida pelo código individual. O código é comparado no banco com seu hash; não há atualização direta de dados oficiais pelos pilotos.


## Resultados e gráfico de desempenho LapTime

Na **Visão Geral**, o painel **Evolução da Corrida** compara os pilotos ao longo das sessões importadas. É possível alternar entre melhor volta, velocidade média e posição final. O gráfico usa até os seis pilotos mais bem colocados na classificação oficial.

A administração importa o PDF em **Visão Geral → Importar PDF LapTime**, seleciona etapa e tipo de sessão, revisa o reconhecimento das linhas e associa cada número de kart ao piloto cadastrado antes de confirmar. O sistema tenta associar automaticamente pelo número do kart e, como alternativa, pelo nome normalizado; a conferência manual continua obrigatória.

O leitor reconhece relatórios de baterias do LapTime/Kart Point (colunas POS, #, Nome, MV, TMV, TT, Gap, INT, T.U.V, TV, VM e UF), além do formato de resumo anterior. Os registros marcados como NC (não classificados) também são importados e mantêm seus tempos e velocidades, mas não são tratados como posições oficiais no gráfico de colocação. PDFs digitalizados sem camada de texto não são importados nesta versão.

O arquivo original é armazenado em um bucket privado. Os resultados publicados são de leitura pública; apenas a administração pode importar, e o banco bloqueia inserções diretas. Arquivos duplicados na mesma etapa são rejeitados por hash SHA-256. A importação não altera automaticamente pontos ou vitórias oficiais: essas regras continuam sob controle da organização.


### Fotos de perfil dos pilotos

Na **Área do Piloto**, depois de entrar com seu código individual, cada participante pode adicionar ou trocar a própria foto (PNG, JPG ou WEBP, até 5 MB). O upload passa pela Edge Function `pilot-profile-photo`, que confere o código no banco antes de enviar o arquivo ao bucket público `driver-photos`. A URL só é vinculada ao cadastro do próprio piloto por uma função que valida novamente o código e limita a frequência de troca.

A organização mantém o controle administrativo existente na área de pilotos e pode substituir a foto de qualquer participante a qualquer momento. A tabela `drivers` continua com política de UPDATE restrita a administradores; o piloto não recebe permissão de atualização direta.
