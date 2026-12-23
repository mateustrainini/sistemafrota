# Planejamento: Sistema de Gestão de Frota

Preparado para Mateus · 22 de dezembro de 2026

## Visão geral

Sistema web para cadastrar veículos por placa, lançar abastecimentos e manutenções e ver, por mês, quanto cada veículo rodou e gastou.

Stack definida para esta implementacao:

- **Backend:** Node.js com Express.
- **Banco e autenticacao:** Supabase (PostgreSQL e Supabase Auth).
- **Interface:** HTML, CSS, Bootstrap e JavaScript puro.
- **Gráficos:** Chart.js (estrutura carregada; graficos fazem parte da etapa 5).

## Menu lateral e telas

| Menu | O que tem na tela |
| --- | --- |
| Dashboard | Cartões do mês (km rodado, litros, gasto com combustível, gasto com manutenção), gráficos e ranking |
| Veículos | Lista, busca por placa, cadastro, edição e página de histórico de cada veículo |
| Abastecimentos | Lançamento e lista com filtro por veículo e período |
| Manutenções | Lançamento e lista com filtro por veículo, tipo e período |
| Relatórios | Resumo mensal, consumo por veículo e comparativo |
| Configurações | Tipos de manutenção e usuários |

## Como organizar os dados

### usuarios

`id`, `nome`, `login` (único), `senha_hash`, `ativo`

### veiculos

`id`, `placa` (única), `tipo` (caminhão, carro, utilitário), `marca`, `modelo`, `ano`, `combustivel`, `km_inicial`, `ativo`

Veículo vendido ou parado é desativado, não excluído, para o histórico continuar nos relatórios.

### abastecimentos

`id`, `veiculo_id`, `data`, `km`, `litros`, `preco_litro`, `valor_total`, `tanque_cheio` (sim/não), `posto`, `observacao`

### tipos\_manutencao

`id`, `nome`, `ativo`

Já vem preenchida com: troca de óleo, filtros, pneus, alinhamento e balanceamento, freios, suspensão, embreagem, parte elétrica, motor, revisão geral e outros.

### manutencoes

`id`, `veiculo_id`, `tipo_id`, `data`, `km`, `local`, `custo`, `descricao`

A `descricao` detalha o serviço, principalmente quando o tipo for “outros”. Se uma ida à oficina tiver vários serviços, lance um registro para cada um.

## Regras de cálculo

### Consumo médio

O consumo só é confiável **de um tanque cheio até o próximo**:

`km/l = (km do tanque cheio atual − km do tanque cheio anterior) ÷ litros abastecidos depois do anterior, incluindo o atual`

Exemplo: tanque cheio com 10.000 km, depois um abastecimento parcial de 80 L e outro tanque cheio de 120 L com 10.800 km. O consumo é 800 ÷ 200 = **4 km/l**.

O primeiro tanque cheio serve só de ponto de partida. O relatório do intervalo mostra: dias entre as datas, km rodados, litros, valor gasto e km/l.

### Números do mês

- **Gasto com combustível:** soma de `valor_total` dos abastecimentos do mês.
- **Gasto com manutenção:** soma de `custo` das manutenções do mês.
- **Km rodado:** maior km lançado no mês menos o último km anterior ao mês (ou o `km_inicial`).
- **Custo por km:** (combustível + manutenção) ÷ km rodado. Se o km for zero, mostrar “sem dados”.

O gasto do mês e o consumo médio são contas separadas: o combustível comprado no fim do mês pode ser usado no mês seguinte.

### Validações

- Placa salva em maiúsculas, sem traço, aceitando o padrão antigo e o Mercosul.
- O km precisa ser coerente com os lançamentos anteriores e posteriores pela data, considerando abastecimentos e manutenções.
- Litros e preço maiores que zero. O `valor_total` é calculado pelo sistema, com opção de ajustar os centavos pela nota.

## Dashboard e relatórios

- **Cartões:** totais do mês e variação em relação ao mês anterior.
- **Gráfico de barras:** combustível e manutenção por veículo.
- **Gráfico de linha:** gasto total nos últimos 6 ou 12 meses.
- **Ranking:** quem mais e quem menos gastou no mês.

O ranking deve permitir ordenar por **gasto total** e por **custo por km**. Um caminhão que roda o dobro tende a gastar mais sem ser menos eficiente. Veículos sem lançamento no mês ficam fora do ranking de menor gasto.

## Etapas de desenvolvimento

### Etapa 1: Base — implementada

Esquema do Supabase, API Express, login pelo Supabase Auth e layout responsivo com menu lateral. As chaves privadas ficam exclusivamente no servidor.

**Pronto quando:** dá para entrar no sistema e navegar pelas telas vazias.

### Etapa 2: Veiculos — implementada

Cadastro, edicao, ativacao/desativacao e busca por placa. A placa e normalizada e validada nos padroes antigo e Mercosul; o banco impede duplicidade por usuario.

**Pronto quando:** não é possível cadastrar a mesma placa duas vezes.

### Etapa 3: Abastecimentos — implementada

Lancamento, edicao, listagem, filtros por veiculo e periodo, validacao de km junto ao historico de manutencoes e calculo de consumo entre tanques cheios.

**Pronto quando:** o exemplo acima resulta em 4 km/l.

### Etapa 4: Manutencoes — implementada

Tipos padrao, lancamento, edicao, filtros, validacao de km e historico por veiculo.

**Pronto quando:** o histórico mostra o que foi feito, onde, o custo e o km.

### Etapa 5: Relatorios e dashboard — implementada

Consultas mensais, comparativo com o mes anterior, cartoes de indicadores, graficos de custos por veiculo e serie mensal, relatorio detalhado por veiculo e ranking por gasto total/custo por km.

**Pronto quando:** os totais batem com uma conta manual de um mês de teste.

### Etapa 6: Testes e publicacao — implementada; publicacao real pendente de ambiente

Testes automatizados para calculos de consumo, resumo mensal, custo por km, comparativo e ranking; cabecalhos de seguranca, CSP e limitacao de tentativas de login. O Supabase Auth gerencia senhas/sessoes e o backend acessa o banco por consultas parametrizadas do cliente Supabase. Guia e script de backup/restauracao adicionados.

Para publicar, ainda e necessario configurar credenciais do Supabase, HTTPS e o host escolhido, e conferir um mes real de dados e a restauracao de um backup.

## Estrutura de pastas

```
frota/
  public/
    index.html
    login.html, dashboard.html, vehicles.html, fuel.html, maintenance.html, reports.html
    css/ (style.css importa general.css e os estilos de cada tela)
    js/ (app.js e scripts específicos de cada tela)
  lib/fleet-calculations.js
  api/
    index.js, clients.js, helpers.js, authenticate.js
    routes/ (modulos por grupo: auth, veiculos, combustivel, manutencao e relatorios)
  test/fleet-calculations.test.js
  scripts/backup.ps1
  server.js
  banco.sql
  .env.example
  package.json
```

## Melhorias para depois

- Alerta de manutenção preventiva por km ou data (ex.: troca de óleo).
- Cadastro de motoristas e vínculo com o abastecimento.
- Exportar relatórios em PDF ou CSV.
- Foto da nota fiscal no lançamento.

## Configuracao local

1. Crie um projeto no Supabase e execute `banco.sql` no SQL Editor.
2. Crie o usuario inicial em **Authentication > Users** no painel do Supabase.
3. Copie `.env.example` para `.env` e preencha URL, anon key e service role key do projeto. A service role key deve permanecer apenas no servidor.
4. Execute `npm install` e `npm start`; acesse `http://localhost:3000`.

O escopo atual usa uma frota isolada por usuario. Os relatorios estao implementados; a conexao e publicacao em producao aguardam as credenciais e o host escolhidos.