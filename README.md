# brechas.pt

Registo independente de incidentes com possível impacto em dados pessoais em Portugal. Podes procurar uma entidade, consultar as fontes de uma notícia e perceber que medidas tomar. As notícias recolhidas automaticamente ficam públicas com a indicação «Por validar» até à revisão editorial.

[Site em produção](https://brechas-pt.vercel.app/) · [Casos de uso](docs/CASOS-DE-USO.md) · [Exemplo de notícia](docs/noticia.png) · [Backoffice em revisão](docs/revisao.png) · [Guia técnico](DEVELOPMENT.md)

![Registo português com separadores para empresas e instituições e série anual da CNPD](docs/registo.png)

## Explorar o registo

- [Brechas](https://brechas-pt.vercel.app/brechas), [empresas](https://brechas-pt.vercel.app/empresas) e [instituições](https://brechas-pt.vercel.app/instituicoes) com pesquisa imediata, filtros combinados, histórico por entidade e marca de novidade. A tecla `/` abre a pesquisa.
- [Estatísticas e mapa](https://brechas-pt.vercel.app/estatisticas), [relatório anual](https://brechas-pt.vercel.app/relatorio/2026), prazos de divulgação, fornecedores, certificações e decisões documentadas.
- [Guias](https://brechas-pt.vercel.app/guias) por tipo de dado e modelos para pedir acesso e apagamento. A seleção em [As minhas empresas](https://brechas-pt.vercel.app/minhas-empresas) só existe no navegador.
- [RSS, ficheiros CSV e JSON e servidor MCP](https://brechas-pt.vercel.app/conectar). O site está disponível apenas em português de Portugal.
- [Comunicações confidenciais](https://brechas-pt.vercel.app/admin/avisos) com ativação pela equipa editorial. Consulta a [configuração e os limites](docs/VERCEL.md#comunicações-confidenciais) antes de receber mensagens.

O registo e os relatórios usam apenas as versões públicas das notícias. As séries nacionais da CNPD e do CERT.PT são transcrições dos relatórios identificados na página. Têm períodos e metodologias diferentes. A equipa atualiza estes indicadores em [indicadores.ts](src/data/indicadores.ts) quando confirma um novo relatório. A recolha diária de notícias é independente.

## Publicar na Vercel

A Vercel publica automaticamente as alterações ao ramo `main` deste repositório. As notícias têm um processo de aprovação próprio no backoffice. Para configurar outra instalação, segue o [guia de publicação](docs/VERCEL.md).

Acompanha a atividade nos [logs da Vercel](https://vercel.com/brechas/brechas-pt/logs?timeline=pastHour&live=true). O [guia de diagnóstico](docs/VERCEL.md#logs-da-aplicação) explica como identificar falhas de recolha, pedidos recusados e erros de armazenamento.

## Experimentar localmente

Precisas de Git, Node.js 24 atualizado (24.16 ou posterior na série 24) e npm. O servidor usa SQLite, incluído no Node.js.

```sh
git clone https://github.com/joelalves/brechas.pt.git
cd brechas.pt
npm ci
npm run demo
```

Abre o [registo local](http://127.0.0.1:4321/) e o [backoffice](http://127.0.0.1:4321/admin). Entra com o utilizador `editor` e a palavra-passe temporária que aparece no terminal. A demonstração corre apenas na máquina local. Ao terminares com Ctrl+C, a aplicação elimina a base temporária.

A demonstração inclui seis fichas com fontes públicas sobre Dominios.pt, Universidade da Madeira, EPAL, Worten, CTT e TAP Air Portugal. Os níveis de risco são avaliações editoriais. As medidas propostas visam reduzir o risco e não atribuem causas sem confirmação.

## Série histórica desde 2020

A [comparação anual](https://brechas-pt.vercel.app/estatisticas#historico) contabiliza fichas pela divulgação de referência. Os [casos e fontes](https://brechas-pt.vercel.app/dados/registo.csv) e a [série anual](https://brechas-pt.vercel.app/dados/anual.csv) podem ser descarregados em CSV ou JSON. A série distingue o grau de confirmação da exposição do estado de revisão editorial. A última coluna conta apenas os incidentes com data de ocorrência conhecida, agrupados por esse ano. A cobertura depende das fontes disponíveis e não representa o total nacional.

O [arquivo inicial](src/server/arquivo.ts) inclui 32 casos e uma notícia em investigação editorial. As alegações em investigação têm uma [exportação própria](https://brechas-pt.vercel.app/dados/acompanhamento.json) e não entram nas estatísticas. A recolha incorpora as fichas uma vez e preserva as decisões tomadas no painel. Os números visíveis no site acompanham as publicações, correções e retiradas.

## Coimas e vias legais

Cada notícia tem atalhos para a situação da coima, os passos legais e os modelos de pedido de acesso e reclamação à CNPD. Os modelos são copiados no dispositivo. O envio é feito pelo próprio titular no canal oficial.

No backoffice, abre «Editar notícia» e preenche «Coima e decisão» com a referência do processo, autoridade, âmbito, data de publicação da fonte, montante em euros, explicação e ligação pública. Mantém a referência inicial em caso de recurso e atualiza o valor em vigor segundo as fontes. Seleciona «Coima impugnada» se houver recurso documentado. Deixa em branco um montante desconhecido. Uma decisão sem coima ou uma anulação exige fonte e montante em branco. Para remover uma associação incorreta, limpa a secção, guarda e publica a correção.

As associações iniciais em `src/server/decisoes.ts` usam o identificador do incidente. O backoffice prevalece, incluindo remoções explícitas. A recolha de notícias não infere sanções pelo nome da entidade. O registo apresenta os montantes conhecidos por notícia e permite ordenar por [maior coima](https://brechas-pt.vercel.app/?ordem=coima#registo). Aceita o filtro `?coima=com` e a lista de processos está em `/sancoes`. O resumo de `/estatisticas#coimas` separa Portugal das autoridades estrangeiras e conta uma vez cada processo publicado. As coimas impugnadas entram no total anunciado. As anuladas ficam de fora. Os totais não representam cobranças nem indemnizações.

Os ficheiros `/dados/coimas.csv` e `/dados/coimas.json` incluem uma linha por processo. Em `/dados/registo.json`, `coima_estado` distingue as situações e `coima_eur` é nulo se não houver valor contabilizável. A data da notícia e a data da fonte sobre a coima têm campos distintos.

## Recolha automática

Em [Fontes](https://brechas-pt.vercel.app/fontes) estão os canais configurados. Os quatro canais do RansomFeed e Hacker News produzem apenas pistas privadas. A consulta diária e a consulta de todas as fontes incluem estes canais. No [backoffice](https://brechas-pt.vercel.app/admin/pistas) podes consultar cada grupo em separado, arquivar uma pista ou usá-la para preparar um rascunho. Só são armazenados o identificador, o título, a data e uma ligação canónica ao agregador. Uma publicação pode remeter para uma ocorrência já documentada.

### Pesquisa editorial horária

A tarefa do ChatGPT lê o [prompt](docs/brechas-pt-prompt.md) e o [catálogo](docs/brechas-pt-fontes.json) no mesmo commit de `main` a cada hora, a partir de 30 de dezembro de 2026 às 07h00 de Lisboa. Funciona em simulação, com alertas de novidades ou bloqueios novos. A recolha diária da Vercel continua independente.

Para alterar as fontes, [edita o JSON](https://github.com/joelalves/brechas.pt/edit/main/docs/brechas-pt-fontes.json) e guarda em `main`. Não precisas de editar o prompt, o HTML ou o número de versão.

- Duplica uma entrada, atribui um ID livre como `F66`, usa um URL HTTPS público e atualiza o nome, o tipo, o grupo, o formato e as notas. Para novas fontes usa `"configurada": false`.
- Usa `"ativa": true` para incluir uma fonte RSS, API ou Web. Para a pausar, usa `"ativa": false`. O formato `Manual` fica reservado à equipa.
- Para suspender a pesquisa no catálogo usa `"execucao_automatica": false`. Para parar os próprios disparos ou mudar de horário, edita a tarefa no ChatGPT. O JSON documenta a cadência. A lista de rede da recolha diária é definida à parte em [fontes.ts](src/server/fontes.ts).
- Para uma ronda manual, descarrega o HTML em [Pistas](https://brechas-pt.vercel.app/admin/pistas) ou abre [brechas-pt-pesquisa.html](docs/brechas-pt-pesquisa.html) localmente. Escolhe **Ler do GitHub** ou seleciona os ficheiros MD e JSON em conjunto. O HTML só prepara o prompt da seleção.

Valida o catálogo com `node --test e2e/pistas.test.ts`. Se uma edição falhar, corrige a entrada ou restaura a versão anterior do ficheiro em `main`.

Um processo diário na Vercel consulta a RTP, o ECO, o Pplware, o SAPO TEK, a iniciativa Cidadãos pela Cibersegurança, o Cibersegurança.pt, o TugaTech e os metadados públicos do Have I Been Pwned. A [configuração da recolha](docs/VERCEL.md#recolha-diária) explica a seleção, a deduplicação e os limites.

No [painel editorial](https://brechas-pt.vercel.app/admin), abre **Por validar**. Podes validar a ficha visível, corrigi-la com **Validar e publicar alterações**, guardar uma revisão privada ou retirar a notícia. **Recolher agora** permite antecipar a execução. O painel indica a última execução e eventuais falhas por fonte.

## Criar uma notícia manualmente

1. Em **Nova notícia**, introduz o título e a entidade para guardar um rascunho.
2. Acrescenta a data de divulgação, o setor, o risco estimado, o grau de confirmação, os tipos de dados, os factos e o impacto. Inclui pelo menos uma fonte HTTPS.
3. Preenche as medidas para a organização, os cuidados ao alcance dos utilizadores e as ações imediatas. Se existir, indica o canal oficial de apoio ou de verificação.
4. Confere a pré-visualização e seleciona **Enviar para revisão**. Verifica as fontes e os destinos das ligações. Podes rejeitar a notícia com um motivo interno ou confirmar a revisão e aprovar.
5. Seleciona **Publicar notícia**. Se escolheres **Guardar rascunho**, só a versão anterior continua pública. A retirada exige um motivo e remove imediatamente a ficha do registo público.

É possível usar contas diferentes ou gerir o ciclo com uma única conta. O painel permite procurar por título e entidade, filtrar por estado e consultar o histórico de decisões.

## Usar dados persistentes num servidor local

Depois de instalar as dependências, usa os comandos seguintes. A importação é opcional e cria apenas rascunhos.

```sh
npm run conta -- editor
npm run importar
npm run build
npm start
```

O registo começa vazio até à primeira publicação ou recolha. As fichas e as contas ficam em `var/brechas.sqlite` por omissão. O [guia técnico](DEVELOPMENT.md) explica como mudar a localização, configurar HTTPS, criar cópias de segurança e correr os testes.

## Privacidade e correções

A pesquisa pública aceita entidades, temas e tipos de dados. Cada notícia inclui uma ligação ao [Have I Been Pwned](https://haveibeenpwned.com/) e, quando disponível, ao canal oficial da entidade. O email é introduzido no serviço externo. O brechas.pt não recebe o email nem o resultado. Um resultado vazio não exclui exposição.

Para propor uma correção, identifica a notícia e uma fonte pública. Evita publicar dados pessoais, ficheiros de fugas, credenciais ou incidentes confidenciais. Consulta a [política de segurança](.github/SECURITY.md).

## Origem e licença

Adaptação de [brechas.es](https://github.com/midudev/brechas.es), de Miguel Ángel Durán (midudev). Mantém a base em Astro, a pesquisa e sugestões adaptadas, os tipos de letra e elementos da identidade visual. O catálogo também recupera a lógica de visitas e o transporte MCP do original. A edição portuguesa tem um servidor Node.js e um backoffice próprio. Os dados operacionais, canais de denúncia e serviços específicos de Espanha ficam separados desta instalação.

Código sob [licença MIT](LICENSE). Tipos de letra sob [SIL Open Font License](src/fonts/OFL.txt). Os nomes das entidades são usados para identificar os incidentes.
