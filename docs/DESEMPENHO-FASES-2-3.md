# Brechas.pt em desenvolvimento · fases 2 e 3

A base de comparação é a revisão `d09fb50` de `dev`, já com a [primeira parte da fase 2](DESEMPENHO-FASE-2.md). A integração `7d9ded2` inclui o original até `737a4b7`, com a pesquisa adaptada a Portugal. Mantêm-se o português, as decisões editoriais, o rodapé português e os filtros de dados sem os cartões removidos. A comparação de imagens usa os mesmos 22 originais após a sincronização.

## Testar em Preview

1. Abrir a [Preview de dev](https://brechas-pt-git-dev-brechas.vercel.app/). Procurar uma entidade pelo teclado, mudar rapidamente de termo, limpar os filtros e voltar atrás. Repetir em telemóvel e com JavaScript desativado. A navegação normal continua disponível.
2. Em `/entidades`, abrir um perfil e guardar a entidade. Recarregar `/minhas-empresas` e confirmar que a seleção se mantém no dispositivo. Verificar no separador de rede que os logótipos conhecidos usam WebP quando suportado.
3. No [painel de desenvolvimento](https://brechas-pt-git-dev-brechas.vercel.app/admin), usar a conta de dev. Verificar a ocupação da base, filtrar por estado e paginar as fichas e as pistas, se a réplica tiver registos suficientes. Os nomes de utilizador, sessões e palavras-passe de produção não são necessários.
4. Se houver relatórios com pedidos, consultar a [vista por domínio](https://brechas-pt-git-dev-brechas.vercel.app/admin?saude=dominios#saude) e a [vista por fonte](https://brechas-pt-git-dev-brechas.vercel.app/admin?saude=fontes#saude). São consideradas até dez rondas recentes. A taxa inclui HTTP 304 e exclui acessos locais à cache e adiamentos. O tempo médio considera a descarga e a análise por pedido. As rondas antigas não contêm tempos por fonte.
5. O agendamento e o acesso ao modelo continuam reservados à produção. A Preview usa armazenamento independente e pode não ter o histórico ou as pistas da produção. Para testar os casos de escrita sem fazer uma recolha real, executar os testes locais indicados abaixo.

## Integridade, limites e recuperação

- A ronda reutiliza a cópia que obteve a reserva exclusiva. A gravação depende do ETag. Uma edição concorrente desencadeia uma única repetição da integração sobre a versão atual, sem voltar a contactar as fontes ou a IA. A confirmação final volta a ler o Blob. As duas gravações preservam a exclusividade e a publicação com libertação da reserva.
- A preparação lê as fichas uma vez. Exclui do seguimento automático as versões privadas divergentes. A verificação de processos também considera rascunhos e fichas retiradas para impedir duplicações. Mantêm-se o histórico e o estado «Por validar» nas alterações relevantes.
- A IA mantém o modelo GPT-5.4 nano, até oito candidatos e uma chamada. A redução de texto só remove repetições literais dentro do mesmo artigo. Os contadores de entrada, saída e cache aparecem apenas se fornecidos e válidos. O tamanho em bytes não permite inferir a poupança de tokens.
- A compactação agrupa 128 pistas arquivadas de cada vez, no máximo um lote por ronda. Guarda título e URL comprimidos em SQLite e mantém identificador, data, decisão e deduplicação. Não apaga notícias. A descida do tamanho do ficheiro não é imediata em bases existentes, pois as páginas libertadas são reutilizadas.
- Para reverter um lote, trabalhar numa cópia privada offline, listar os identificadores em `arquivo_pistas` e usar `restaurarLotePistas(db, lote)` de `src/server/arquivo-pistas.ts`. Confirmar contagens, referências, `PRAGMA integrity_check` e `PRAGMA foreign_key_check`. A operação é transacional e mantém as pistas encerradas. Restaurar os lotes antes de regressar a uma versão que precise de ler títulos arquivados diretamente. Confirmar o tamanho antes de qualquer reposição.

O limite de 8 MiB é da aplicação. Os avisos surgem no painel e nos logs da escrita ou da recolha. As leituras públicas não geram uma sequência de alertas.

| Ocupação | Medida |
| --- | --- |
| 60% | Acompanhar bytes por ronda, páginas livres e dimensão do histórico. |
| 75% | Rever o crescimento e a retenção sem apagar dados. Os dois índices opcionais do painel só são criados se a imagem continuar abaixo deste limiar. |
| 85% | Preparar uma migração numa cópia isolada. Comparar fichas, versões, decisões, origens, pistas, contagens e tempos antes de escolher um novo armazenamento. |
| 95% | Tratar como crítico. Confirmar uma cópia recuperável, testar a migração e planear com o responsável uma janela sem escritas e o regresso à versão anterior. |
| Acima de 8 MiB | A escrita é recusada e a versão anterior permanece disponível. Verificar o tamanho recusado e a integridade antes de retomar. |

## Ensaios de servidor

Medições locais com Node 24, SQLite de teste, respostas de rede controladas e Blob simulado. As linhas são experiências independentes que isolam cada alteração. Não representam o tempo total da recolha.

| Cenário | Antes | Depois |
| --- | ---: | ---: |
| Ronda normal, descargas completas / revalidações da escrita / gravações | 4 / 2 / 2 | 2 / 1 / 2 |
| Bytes lidos na segunda ronda de 1 001 fichas, antes dos índices opcionais | 18 268 160 | 9 142 272 |
| Preparação, fichas descodificadas / consultas à lista | 2 002 / 2 | 1 001 / 1 |
| Preparação em ms, média / p95 | 36,62 / 50,04 | 23,40 / 28,62 |
| Integração sem novidades em ms, média / p95 | 24,90 / 38,13 | 18,20 / 32,15 |
| Corpo do pedido à IA para oito candidatos, sem / com repetição literal, bytes | 6 721 / 8 513 | 6 131 / 6 131 |
| Painel com 1 000 notícias, primeira página / página 40, ms | 1,485 / 5,280 | 0,236 / 0,257 |
| Imagem SQLite do ensaio com os índices, bytes | 4 399 104 | 4 476 928 |
| Pistas pendentes, listagem de 1 000 / página de 25, média e p95 em ms | 1,887 / 2,369 | 0,266 / 0,404 |
| 2 000 pistas arquivadas em 40 lotes, bytes | 897 024 | 684 032 em tabelas antigas e 462 848 nas novas |

Para a preparação e a integração usaram-se seis aquecimentos e 36 pares alternados, com 1 000 notícias e uma investigação. A paginação das pistas usou cinco aquecimentos e 60 pares. A leitura do painel compara o décimo tempo ordenado de 18 medições após quatro aquecimentos, com igualdade dos resultados. A pesquisa por texto ainda percorre o estado selecionado. Um índice adicional de publicação não justificou o espaço nos ensaios. A compactação foi testada sem notícias novas e sem `VACUUM`.

## Recursos e experiência do leitor

| Medida | Antes | Depois |
| --- | ---: | ---: |
| 22 logótipos, bytes PNG / WebP sem perdas | 146 915 | 89 820 |
| Dois SVG, bytes | 1 262 | 1 209 |
| JavaScript comum, bytes gzip | 2 025 | 1 372 |
| CSS comum, bytes gzip | 8 544 | 8 286 |
| Soma de todos os ficheiros JavaScript, bytes gzip | 5 106 | 5 306 |
| Ficheiros da função `_render.func`, bytes sem compressão | 21 724 414 | 1 824 195 |
| Página inicial em Lighthouse móvel, bytes transferidos | 130 189 | 127 763 |
| Desempenho Lighthouse, mediana e intervalo | 99 (69–100) | 100 (82–100) |
| LCP Lighthouse móvel, mediana em ms | 1 529 | 1 364 |
| CLS Lighthouse móvel, mediana | 0,014 | 0 |
| TTFB local a 390 / 1 366 px, medianas em ms | 19,4 / 14,7 | 19,5 / 12,6 |
| INP local a 390 / 1 366 px, medianas em ms | 264 / 16 | 16 / 16 |
| CLS local a 390 / 1 366 px, medianas | 0,0013 / 0,0473 | 0 / 0,0473 |
| Pedidos iniciais / pesquisa rápida de «repsol» | 9 / 1 | 9 / 1 |

A função deixou de incluir a transformação de imagens. Os WebP são gerados no build e os PNG originais continuam disponíveis. O código de favoritos é carregado apenas nas páginas que o usam. A divisão acrescenta 200 bytes gzip no conjunto de scripts, com uma redução de 653 bytes no módulo comum. A soma de todos os scripts não equivale à transferência de uma página. As dimensões da função correspondem ao build local do adaptador Vercel.

Foram feitas três passagens de Lighthouse móvel e três de Chromium por largura com Web Vitals no servidor Node local, usando a mesma amostra de 39 notícias. A variação no arranque é considerável. O INP inicial a 390 px variou entre 8 e 1 200 ms. O TTFB móvel manteve-se praticamente igual. Estes dados não permitem concluir que os utilizadores em produção tenham os mesmos ganhos.

Um primeiro ensaio encontrou um salto do gráfico durante a chegada do HTML. Num ensaio separado com três fragmentos e pausas de 1 200 e 450 ms, a maior deslocação a 390 e 760 px passou de 0,735 e 0,786 para zero. O gráfico aguarda pelo final da lista nestas larguras. A 768 e 1 366 px mantém-se visível antes da chegada da lista.

## Balanço das quinze áreas

A prioridade indica a ordem de intervenção. As três letras estimam impacto, esforço e risco em alto (A), médio (M) ou baixo (B). Os caminhos abreviados identificam os ficheiros principais de implementação ou verificação.

| Área | Estado | Problema e solução | Prioridade · impacto/esforço/risco | Ficheiros |
| --- | --- | --- | --- | --- |
| 01. Esqueletos | ⚪ Não aplicável | As listas chegam renderizadas. A pesquisa mantém o resultado anterior enquanto aguarda. | — | `Resultados.astro` |
| 02. Imagens | ✅ Implementado e validado | Os PNG eram maiores. Gerar WebP sem perdas, testar os píxeis e preservar a alternativa PNG. | P2 · M/B/B | `logotipos.ts`, `[nome].webp.ts`, `Entidade.astro`, `recursos.test.ts` |
| 03. Pedidos repetidos | ✅ Implementado e validado | Eliminar duas descargas da base por ronda normal e reutilizar decisões em conflitos. | P1 · A/M/M | `execucao.ts`, `vercel.ts`, `capacidade-blob.test.ts` |
| 04. Pesquisa | ✅ Implementado e validado | Reaproveitar a normalização, manter a espera curta, o cancelamento e a submissão normal de recurso. | P1 · M/B/B | `busqueda.ts`, `resultados.ts`, `index.astro` |
| 05. Paginação | ✅ Implementado e validado | Limitar também as pistas a 25. Obter uma pista pelo ID para edição e contar sem carregar toda a lista. | P1 · A/M/B | `pistas.ts`, `admin/pistas.astro`, `admin/[id].astro` |
| 06. CDN | ✅ Implementado e validado | Configurar cache diária dos logótipos e da impressão digital. Os dados privados ficam excluídos. | P2 · M/B/B | `vercel.json` |
| 07. Trabalho em segundo plano | 🟢 Já estava otimizado | O agendamento continua separado da navegação. | — | `api/recolher.ts` |
| 08. Consultas repetidas | ✅ Implementado e validado | Reduzir descodificações, agrupar origens e indexar ordenação do painel. | P1 · A/M/M | `db.ts`, `ronda.ts`, `editorial.ts`, `recolha.ts` |
| 09. Cache e crescimento | ✅ Implementado e validado | Manter a cache pública isolada e limitar o crescimento de pistas arquivadas. Medir a ocupação e avisar antes do limite. | P1 · A/M/M | `limite-blob.ts`, `arquivo-pistas.ts`, `logs.ts` |
| 10. Dependências | ✅ Implementado e validado | Usar Sharp apenas no build, eliminar regras sem uso e separar o código de favoritos. | P2 · A/M/B | `astro.config.mjs`, `package.json`, `global.css`, `favoritos.ts` |
| 11. APIs externas | ✅ Implementado e validado | Preservar limites e Retry-After. Identificar falhas, duração e taxa de sucesso por fonte e domínio. | P2 · M/M/B | `saude-fontes.ts`, `LigacoesRecolha.astro`, `pistas-painel.test.ts` |
| 12. Streaming de IA | ⚪ Não aplicável | A integração exige uma decisão estruturada completa. Reduziram-se repetições e mediu-se o consumo quando comunicado. | P2 · M/B/M | `inteligencia.ts`, `agente-desempenho.test.ts` |
| 13. Atualização otimista | 🟢 Já estava otimizado | Favoritos locais imediatos. As gravações editoriais aguardam confirmação. | — | `Favoritos.astro`, `favoritos.ts` |
| 14. Carregamento diferido | ✅ Implementado e validado | Adiar logótipos abaixo da lista, antecipar as fontes da capa e evitar o salto do gráfico. | P2 · M/B/B | `Layout.astro`, `Registo.astro`, `portal.css` |
| 15. Paralelismo | 🟢 Já estava otimizado | Manter os limites por domínio e testar a edição concorrente com a recolha. | — | `vercel.mjs`, `capacidade-blob.test.ts` |

## Validação e limites

- Executar `npm ci`, `npm run check`, `npm test` e `npm run test:vercel` sequencialmente. Os dois últimos refazem o build. A análise estática passou em 160 ficheiros e passaram 134 testes de aplicação e 26 do adaptador. O projeto não tem um comando próprio de lint. A formatação dos ficheiros de código alterados foi verificada com Prettier.
- Em Chromium local, a 1 366 e 390 px com JavaScript e a 320 px sem JavaScript, verificaram-se painel, filtros, diretório, 53 pistas em três páginas e vistas de saúde dos canais com falha simulada. Com JavaScript verificaram-se também favoritos, foco do teclado e recuperação de respostas HTTP 503 e HTML incompleto. O ensaio sem JavaScript confirmou a pesquisa por submissão normal.
- A validação em laboratório não mede CPU, memória, cache ou p95 do serviço real, custos faturados ou dados de campo. Em produção, acompanhar esses indicadores quando houver uma publicação autorizada. Manter a configuração da recolha e os dados de produção independentes destes ensaios.

## Reavaliação de 31 de dezembro de 2026 em dev

A referência desta medição é `a95ff8a`. A paginação das fichas e das pistas, a espera por domínio após HTTP 429, as variantes WebP e o carregamento diferido já estavam integrados. Um teste adicional simula um limite de dez horas recebido às 23h, conserva a referência às 07h e confirma que volta a ser consultada uma só vez às 09h.

- **P2, logótipos.** O índice de nomes usa exclusivamente o inventário do build e conserva a preferência PNG, WebP e SVG. Na projeção de cada versão pública, um conjunto substitui as cópias sucessivas de listas de nomes repetidos. A pesquisa no catálogo de incidentes evita descodificar listas de fontes sem o domínio relevante. A validação exata do URL e as escolhas locais da redação mantêm-se.
- **P2, pesquisa.** Um indicador visual surge após 300 ms de espera do pedido e desaparece quando termina ou é cancelado. Usa o estado de acessibilidade existente, sem JavaScript adicional. Com movimento reduzido, o traço é estático. Em ecrãs largos, os contadores reservam dois algarismos para estabilizar a largura do campo.
- **P3, empacotamento.** As dez dependências diretas de execução têm uso. A conversão das imagens recebidas pelo agente passou a exigir `sharp` no servidor desde a primeira medição das fases 2 e 3. O módulo é importado apenas ao converter uma imagem. Retirá-lo impediria a validação e a conversão. Não se alteraram as dependências.

### Ensaio local

Node 24.24.0, SQLite em memória, 12 aquecimentos por versão e 80 pares alternados por dimensão, sem pedidos externos. Uma em cada três fichas usa a mesma marca local e as restantes alternam entre oito entidades com miniaturas de 1 200 bytes já guardadas. Cada ficha contém 1 400 caracteres de factos e um URL distinto. A preparação mede apenas a procura de logótipos em falta. A projeção mede apenas a associação das miniaturas à lista pública. Valores em milissegundos, média / p95.

| Operação | Fichas | Antes | Depois |
| --- | ---: | ---: | ---: |
| Projeção | 50 | 0,179 / 0,315 | 0,137 / 0,221 |
| Preparação | 50 | 0,438 / 0,615 | 0,385 / 0,552 |
| Projeção | 1 000 | 1,371 / 1,884 | 0,402 / 0,580 |
| Preparação | 1 000 | 5,386 / 6,117 | 4,691 / 5,465 |

Nas duas compilações para a Vercel, a soma dos ficheiros JS comprimidos individualmente com gzip foi de 5 288 bytes. O CSS passou de 14 278 para 14 509 bytes e a função sem compressão de 21 773 248 para 21 773 440 bytes. Os 68 PNG totalizam 530 500 bytes e os WebP sem perdas 371 728 bytes. Estes tamanhos representam o inventário completo, não o tráfego de uma visita.

Em Chromium com 20 fichas fictícias, duas entradas rápidas originaram um único pedido. Antes da reserva de espaço, a largura do campo passou de 343 para 348 px com a mudança de contagens. Depois manteve-se em 327 px a 1 366 px, 254 px a 390 px com movimento reduzido e 190 px a 320 px. O foco manteve-se nas três larguras. Não foram medidos tempos de utilizadores reais.
