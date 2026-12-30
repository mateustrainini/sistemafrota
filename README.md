# Gestao de frota

Aplicacao web para cadastrar veiculos, abastecimentos e manutencoes. A interface e servida pelo Express; autenticacao e persistencia usam Supabase.

## Preparar o Supabase

1. Crie um projeto Supabase e execute [banco.sql](./banco.sql) no SQL Editor.
2. Em **Authentication > Users**, crie o usuario inicial (e-mail e senha).
3. Copie `.env.example` para `.env` e preencha os dados em **Project Settings > API**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DRIVER_DEFAULT_PASSWORD`: senha inicial compartilhada pelos novos motoristas (8 a 128 caracteres); configure uma senha forte e mantenha-a privada.

Nunca use ou publique a service role key no navegador ou em repositorios.

## Executar

Requer Node.js 22 ou superior (versao exigida pelo cliente Supabase utilizado).

```sh
npm install
npm start
```

Abra `http://localhost:3000`. Para executar os testes automatizados, rode `npm test`. O endpoint `GET /api/health` confirma que o processo web esta respondendo; ele nao substitui uma verificacao de conexao com o banco.

## Estrutura do projeto

```text
.
├── api/                 Adaptador de entrada para a publicacao serverless
├── backend/             API Express, autenticacao e rotas
├── lib/                 Calculos compartilhados da frota
├── scripts/             Utilitarios operacionais, como o backup
├── test/                Testes automatizados
├── views/
│   ├── admin/
│   │   ├── dashboard.html, drivers.html, fuel.html
│   │   ├── maintenance.html, reports.html, vehicles.html
│   │   ├── css/         Folhas de estilo da administracao
│   │   └── js/          Scripts da administracao
│   ├── logo/            Logos, favicon e icones
│   ├── motorista/
│   │   ├── painel.html
│   │   └── js/painel.js
│   └── public/
│       ├── index.html
│       └── login.html
├── banco.sql            Estrutura e politicas do banco Supabase
├── server.js            Inicializacao do servidor web
└── vercel.json          Reescritas para publicacao na Vercel
```

O servidor publica a arvore inteira de `views/` sob `/views/`, mantendo os caminhos de URL iguais aos caminhos fisicos: por exemplo, `views/admin/dashboard.html` fica em `/views/admin/dashboard.html`, seu CSS em `/views/admin/css/style.css`, e o painel em `/views/motorista/painel.html`. Os caminhos antigos na raiz continuam disponiveis como aliases de compatibilidade.

## Escopo implementado

- Login e sessao Supabase, layout responsivo com navegacao.
- Cadastro, edicao, desativacao e busca de veiculos e motoristas.
- Tela de Motoristas com cadastro de nome, CPF, CNH, categoria, telefone, e-mail, validade da CNH e status.
- A criação de motorista também cria um usuário confirmado no Supabase Auth com `DRIVER_DEFAULT_PASSWORD`; os dados ficam no registro correspondente de `perfis` (`tipo = 200`), identificado pelo mesmo UUID do usuário.
- API protegida para listagem, cadastro e atualizacao de motoristas em `/api/motoristas`; exclusões removem a conta Auth e seu perfil associado.
- Lancamentos de abastecimento com filtros, total editavel, validacao de quilometragem e consumo entre tanques cheios.
- Lancamentos e historico de manutencoes com tipos padrao e filtros.
- Dashboard com comparativo mensal, indicadores, graficos de custos e ranking por gasto total ou custo por km.
- Relatorio mensal por veiculo com quilometragem, intervalos entre tanques cheios (dias, km, litros, valor e km/L), combustivel, manutencao e custo por km.
- Acesso aos dados compartilhado entre todos os usuarios autenticados; `user_id` registra quem cadastrou o item, nao restringe quem pode consulta-lo ou altera-lo.

## Testes, publicacao e backup

- `npm test` executa os testes deterministas dos calculos de consumo, totais mensais, quilometragem, ranking e limites de mes.
- A API aplica cabecalhos HTTP de seguranca, politica CSP e limite de 10 tentativas de login por IP a cada 15 minutos. A chave service role permanece apenas no backend.
- Publique o servidor Node em um host com HTTPS e Node.js 22+, configure as variaveis de ambiente do `.env.example` no gerenciador de secrets do host e execute `npm start`. Nao publique `.env`.
- Se o host estiver atras de proxy reverso, defina `TRUST_PROXY_HOPS` para a quantidade exata de proxies confiaveis; deixe `0` quando nao houver proxy.
- Configure o Supabase para exigir HTTPS. Execute `banco.sql` no SQL Editor para remover as policies amplas de `authenticated`; RLS permanece habilitado e o acesso aos dados deve ocorrer pelas rotas do backend, que usam a chave `service_role`. A alteracao do arquivo nao atualiza policies ja existentes no projeto: esse passo operacional precisa ser executado no Supabase.
- Para backup manual no Windows: instale o PostgreSQL client tools compativel, defina `SUPABASE_DB_URL` no ambiente (nao no repositorio) e execute `.\scripts\backup.ps1`. O arquivo custom `.dump` e gravado em `backups\`, ignorado pelo Git.
- Agende o backup de acordo com o RPO da operacao, armazene a copia fora do servidor e teste periodicamente a restauracao com `pg_restore` em um projeto de homologacao.
- Antes da publicacao, valide login, cadastro, lancamentos, filtros, calculos e layout em celular usando uma conta e um mes de dados de homologacao.

Esta implementacao nao foi conectada a um projeto Supabase real nem publicada em um host, pois isso requer as credenciais e a escolha do ambiente de producao.
