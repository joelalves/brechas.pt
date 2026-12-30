# Brechas.pt · Desempenho da fase 2

30 de dezembro de 2026 · Branch `dev` · Referência `1dca5dd` após integração da `main` em `8b7b609`

A prioridade foi reduzir o trabalho por pedido no painel e as operações repetidas na recolha. Com 1 001 fichas no painel, o HTML da primeira página passou de 538 065 para 22 612 bytes. A integração de uma ronda sem novidades evitou 1 038 tentativas de inserir origens já conhecidas. A alteração mantém a base SQLite e os serviços existentes.

## Protocolo e resultados

Ensaio local com Node 24.24.0, Astro compilado, SQLite, HTTP em loopback e uma sessão editorial de teste. A base de ensaio inclui o arquivo de exemplo e entidades sintéticas. Cada cenário tem 39, 500 ou 1 000 notícias públicas e uma em investigação. A investigação conta no painel e fica fora do diretório. As duas versões usaram os mesmos dados. Não houve acesso à base de produção.

A tabela apresenta a comparação final. Cada rota teve seis pedidos de aquecimento por versão, seguidos de 70 pares no cenário pequeno e 30 pares nos restantes. Cada par alternou qual versão respondeu primeiro. Mediu-se o tempo até à leitura completa do corpo. O p95 usa a posição superior e a CPU inclui cliente e servidor no mesmo processo. As colunas indicam antes → depois. Os tempos locais variam com a carga da máquina. Os bytes gzip foram calculados sobre o corpo da última resposta de cada série.

| Públicas | Rota | Média (ms) | p95 (ms) | CPU/pedido (ms) | HTML (bytes) | Gzip (bytes) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 39 | `/admin` | 7,68 → 3,55 | 13,69 → 5,21 | 10,78 → 5,37 | 30 834 → 22 604 | 4 874 → 4 029 |
| 39 | `/admin?q=repsol` | 4,69 → 3,21 | 9,16 → 5,33 | 5,82 → 4,24 | 9 703 → 9 703 | 2 558 → 2 556 |
| 39 | `/entidades` | 4,08 → 4,12 | 7,93 → 6,09 | 6,15 → 6,54 | 33 387 → 33 402 | 5 326 → 5 331 |
| 39 | `/minhas-empresas` | 4,77 → 4,06 | 9,90 → 6,45 | 8,13 → 7,56 | 40 336 → 34 132 | 6 883 → 6 484 |
| 500 | `/admin` | 91,78 → 9,11 | 191,71 → 16,60 | 96,63 → 11,26 | 274 062 → 22 608 | 12 040 → 4 022 |
| 500 | `/admin?q=repsol` | 19,68 → 10,40 | 32,64 → 16,80 | 23,88 → 11,19 | 9 706 → 9 706 | 2 553 → 2 551 |
| 500 | `/entidades` | 17,40 → 9,62 | 25,72 → 10,77 | 24,09 → 12,13 | 330 472 → 40 617 | 15 912 → 4 863 |
| 500 | `/minhas-empresas` | 20,99 → 17,17 | 31,31 → 23,68 | 28,82 → 23,01 | 411 928 → 320 501 | 24 062 → 23 330 |
| 1 000 | `/admin` | 137,68 → 10,56 | 258,34 → 12,74 | 148,10 → 13,58 | 538 065 → 22 612 | 18 768 → 4 030 |
| 1 000 | `/admin?q=repsol` | 31,99 → 14,28 | 41,36 → 20,46 | 35,80 → 16,54 | 9 709 → 9 709 | 2 557 → 2 555 |
| 1 000 | `/entidades` | 46,94 → 22,06 | 67,01 → 27,07 | 66,70 → 24,48 | 653 053 → 40 618 | 25 728 → 4 863 |
| 1 000 | `/minhas-empresas` | 54,76 → 39,77 | 78,35 → 51,66 | 71,78 → 44,94 | 815 527 → 631 622 | 40 257 → 38 711 |

**Limites da medição.** No cenário pequeno, o diretório apresentou uma média ligeiramente maior. Os ensaios prévios em processos separados também mostraram variação nos tempos dos favoritos. O número de bytes e de linhas é mais estável do que a latência. O JavaScript partilhado passou de 1 885 para 2 009 bytes gzip e o CSS de 8 503 para 8 531. Não foram medidos LCP, INP, CLS nem latência real da Vercel nesta fase.

## Recolha e armazenamento

Para a integração, simularam-se 53 canais sem novidades em SQLite em memória. Por cenário, houve dez aquecimentos, uma passagem de contagem e 60 pares alternados. O número de tentativas inclui operações antes descartadas pela chave única. A análise comparou as associações e os relatórios, exceto o instante.

| Notícias públicas | Tentativas de inserção em origens | Média (ms) | p95 (ms) |
| ---: | ---: | ---: | ---: |
| 39 | 77 → 0 | 2,638 → 2,202 | 4,097 → 3,866 |
| 500 | 538 → 0 | 15,317 → 13,359 | 17,528 → 17,197 |
| 1 000 | 1 038 → 0 | 30,008 → 29,328 | 38,190 → 38,109 |

Com 34 notícias repetidas, as consultas à tabela de origens passaram de 68 para uma. A memória adicional cresce com o número de origens durante a transação. As leituras das fichas, a validação, o histórico da ronda e a persistência do Blob continuam necessários. Evitar tentativas de inserção não implica eliminar todas as gravações do Blob.

O ensaio de duas séries de oito consultas simultâneas à função da Vercel com Blob simulado produziu uma descarga, uma revalidação 304 e 14 leituras partilhadas. Os contadores por pedido estão descritos em [DEVELOPMENT.md](../DEVELOPMENT.md#desempenho-do-painel-e-da-recolha). A cache pública e os limites das APIs mantêm-se.

## Verificação das 15 áreas

Impacto, esforço e risco são estimativas qualitativas por intervenção. A letra A indica alto, M médio e B baixo. O travessão indica que não foi necessária intervenção nesta fase.

| Área | Estado | Diagnóstico e decisão | Prioridade · impacto/esforço/risco | Ficheiros alterados ou referência |
| --- | --- | --- | --- | --- |
| 01. Esqueletos | ⚪ Não aplicável | As listas chegam renderizadas do servidor. A pesquisa parcial conserva o conteúdo anterior durante a espera. | — | `src/portal.ts` |
| 02. WebP e AVIF | 🟡 Pendente | A conversão dos logótipos requer comparar tamanho e qualidade. | P3 · B/B/B | — |
| 03. Pedidos repetidos | 🟢 Já estava otimizado | Confirmou-se a partilha do GET público por lote. | — | `e2e/vercel.mjs` |
| 04. Pesquisa | ✅ Implementado e validado | A pesquisa pública já cancela pedidos obsoletos. O painel e o diretório evitam normalização de termos vazios e filtram antes de paginar. | P2 · M/B/B | `src/server/editorial.ts`, `src/pages/entidades.astro` |
| 05. Paginação | ✅ Implementado e validado | O painel carregava o arquivo completo. Ficou limitado a 25 fichas e o diretório a 50 entidades. Mantêm-se o histórico por organização e a exportação integral. | P2 · A/M/B | `src/pages/admin/index.astro`, `src/components/Paginas.astro`, `src/data/paginacao.ts`, `src/data/registro.ts`, `src/styles/portal.css` |
| 06. CDN | 🟢 Já estava otimizado | Os recursos estáticos mantêm nomes versionados. O conteúdo editorial continua privado. | — | — |
| 07. Trabalho em segundo plano | 🟢 Já estava otimizado | A recolha agendada é independente da consulta pública. O modo manual aguarda confirmação. | — | `src/server/execucao.ts` |
| 08. Consultas e escritas repetidas | ✅ Implementado e validado | Uma leitura do índice por transação e inserção só de chaves novas. A fila vazia dispensa o cruzamento das fontes. | P2 · A/M/M | `src/server/recolha.ts`, `src/server/pistas.ts`, `e2e/origens.test.ts` |
| 09. Cache e métricas | ✅ Implementado e validado | Medir tamanho, 304, partilhas e bytes confirmados, sem novas consultas ou dados pessoais. | P2 · M/B/B | `src/server/vercel.ts`, `src/server/logs.ts`, `src/server/registo-publico.ts`, `src/middleware.ts`, `src/pages/avisar.astro`, `src/pages/api/aviso.ts` |
| 10. Dependências | 🟡 Pendente | Sem novas dependências. A avaliação do serviço de imagem fica para uma fase dedicada. | P3 · B/M/M | — |
| 11. Prazos e repetições | 🟢 Já estava otimizado | A versão integrada respeita Retry-After por domínio em respostas 429. | — | `e2e/canais.test.ts` |
| 12. Streaming de IA | ⚪ Não aplicável | O fluxo processa decisões estruturadas sem apresentar tokens ao leitor. | — | — |
| 13. Atualização otimista | 🟢 Já estava otimizado | Os favoritos continuam locais e as gravações editoriais aguardam confirmação. | — | `src/portal.ts` |
| 14. Carregamento diferido | ✅ Implementado e validado | Adiar logótipos afastados do início do diretório e manter os casos dos favoritos num modelo inativo até à seleção. | P3 · M/M/B | `src/components/Casos.astro`, `src/pages/minhas-empresas.astro`, `src/portal.ts` |
| 15. Paralelismo | 🟢 Já estava otimizado | Mantêm-se os limites de concorrência da recolha e a partilha de leituras. | — | `e2e/vercel.mjs` |

## Validação e acompanhamento

- `npm run check` analisou 149 ficheiros sem erros, avisos ou sugestões. `npm test` passou 116 testes e `npm run test:vercel` passou 26 com o armazenamento simulado. Ambos os builds foram concluídos. O projeto não define um comando próprio de lint.
- `e2e/painel.test.ts` e `e2e/http.test.ts` cobrem filtros combinados, acentos, caracteres literais, ordenação estável, fusos horários, páginas inválidas, isolamento editorial, autenticação e exportações. Os testes de origens cobrem edições, retiradas, colisões e reversão de transações.
- Chromium local a 1 366 e 390 píxeis com JavaScript e a 320 sem JavaScript. Validaram-se os filtros e os links entre páginas sem transbordo horizontal. Com JavaScript verificaram-se a seleção, a remoção, os riscos, as categorias repetidas e a persistência local. Sem JavaScript a seleção continua a requerer a ativação indicada no aviso.
- A pesquisa por texto no painel ainda percorre os nomes e títulos do estado escolhido. A Vercel ainda precisa da base privada para abrir o painel. A página de favoritos mantém a lista pública no HTML para preservar a seleção local. Acompanhar o tamanho do Blob, a memória e o p95 em Preview antes de considerar alterações à arquitetura.
