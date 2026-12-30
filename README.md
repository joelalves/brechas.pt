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

A [recolha automática](docs/VERCEL.md#recolha-automática) corre na Vercel de duas em duas horas, das 07h às 23h de Lisboa. A aplicação consulta os [canais ativos](https://brechas-pt.vercel.app/fontes), cruza provas e grava diretamente na base privada de produção. Notícias, coimas, correções e validações ficam disponíveis sem commit ou nova publicação da aplicação. O serviço de recolha não precisa de acesso ao GitHub, à interface de administração ou à API de deploy.

Uma fonte oficial ou duas origens jornalísticas independentes podem justificar uma ficha nova. Atualizações materiais de uma ficha pública, mesmo já validada, preservam a versão anterior e ficam **Por validar**. Os casos duvidosos seguem para [Pistas](https://brechas-pt.vercel.app/admin/pistas). Aí podes consultar separadamente o RansomFeed e o Hacker News, arquivar pistas ou preparar um rascunho.

Cada recolha completa, manual ou agendada, volta a cruzar as pistas pendentes com a BD e com as novas fontes. As referências associadas, sem novidade ou claramente fora do âmbito são arquivadas na mesma transação das notícias. Uma falha de leitura, uma dúvida editorial ou uma prova insuficiente mantém a pista disponível. O painel e os logs mostram as contagens da triagem. As consultas avulsas do RansomFeed e do Hacker News continuam privadas.

Consulta [Ligações por domínio](https://brechas-pt.vercel.app/admin?ronda=ultima#dominios) para comparar os códigos HTTP, os tempos e as notícias de cada fonte. Nos logs da Vercel, pesquisa `recolha.ligacao` para ver cada consulta externa ou `recolha.dominio` para ver o resumo de cada domínio. O [guia de diagnóstico](docs/VERCEL.md#diagnosticar-a-consulta-de-uma-fonte) explica como seguir uma ronda.

### Configuração e pesquisa manual

- O serviço usa o [catálogo](docs/brechas-pt-fontes.json) incluído na versão instalada. Uma nova configuração de fontes ou de regras requer publicar a aplicação. Para pausar o horário sem alterar o código, desativa `recolha-editorial` em **Schedules** na Vercel.
- Usa um ID único, um URL HTTPS público e o formato compatível com a fonte. `ativa: false` e `Manual` excluem um canal da recolha. O campo `configurada` identifica leitores específicos. Valida a configuração com `node --test e2e/pistas.test.ts e2e/agente.test.ts`.
- O [prompt](docs/brechas-pt-prompt.md) e a [página de pesquisa](docs/brechas-pt-pesquisa.html) são para simulação. Em **Pistas** podes descarregar uma cópia e escolher **Ler do GitHub** para consultar a última versão. Esta pesquisa apenas propõe alterações e não necessita de credenciais.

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
