# Publicar o brechas.pt na Vercel

A publicação do site e a validação de notícias são operações separadas. A Vercel recebe o código do GitHub. As decisões da equipa editorial ficam no armazenamento privado do projeto.

O projeto [brechas-pt](https://brechas-pt.vercel.app/) já está ligado ao ramo `main` de `joelalves/brechas.pt`. Depois de um push, consulta o estado em **Deployments** e confirma que o identificador do commit coincide com o do GitHub. A função e o armazenamento ficam em Paris (`cdg1`). Os passos seguintes permitem reproduzir a configuração.

## 1. Importar o projeto

No [painel da Vercel](https://vercel.com/new), procura primeiro o projeto `brechas-pt` na equipa `brechas`. Se já existir, abre-o e confirma a ligação ao repositório em **Settings → Git**. Se ainda não existir, importa o repositório com as opções seguintes.

| Campo | Valor |
| --- | --- |
| GitHub | `joelalves/brechas.pt`, ramo `main` |
| Vercel Team | `brechas` |
| Project Name | `brechas-pt` |
| Root Directory | `./` |
| Application Preset | `Astro` |
| Build and Output Settings | Deixar os três seletores desligados. O ficheiro [vercel.json](../vercel.json) define a instalação e a compilação. |
| Environment Variables | Não é necessária nenhuma variável para ver a demonstração. Para ativar a edição segue o passo 2. |

Seleciona **Deploy**. O adaptador oficial do Astro gera uma função Node.js 24 e os recursos estáticos em `.vercel/output`. Depois de a Vercel indicar **Ready**, abre o domínio de produção em **Visit**. Este endereço pode diferir do nome escolhido para o projeto.

Sem armazenamento ligado, o site mostra uma demonstração identificada com seis exemplos, pesquisa, filtros, fichas e ligações de apoio. Nesta fase a edição está fechada e as páginas pedem aos motores de pesquisa que não as indexem. As pré-visualizações dos ramos diferentes de `dev` também usam este modo.

<a id="replica-dev"></a>
### Ambiente isolado da branch dev

1. Usa o ambiente **Preview** do projeto `brechas-pt`. Mantém a proteção da Vercel. Liga um Blob **privado** separado a Preview com o prefixo `BRECHAS_DEV_BLOB` e autenticação OIDC. A ligação ao armazenamento é de Preview. A aplicação só abre a réplica na branch `dev`.
2. Cria `BRECHAS_DEV_EDICAO` e `BRECHAS_DEV_ADMIN_PASSWORD` em **Preview → dev**. A edição é um identificador curto, por exemplo `2026-12-29`. Usa uma frase-passe independente para a conta `editor`. O processo recusa credenciais de produção em DEV.
3. Publica a branch `dev`. Antes de estrear uma edição, [o importador](../scripts/replica-dev.ts) lê os dois catálogos JSON públicos, o RSS, as páginas do registo e o HTML de cada notícia no site português. Confere os títulos, as fontes e a exportação da base reconstruída. Uma divergência interrompe o processo. Os novos deploys preservam uma edição existente.
4. Abre o endereço estável da branch e confirma a faixa **DEV**. Em `/admin`, testa a validação, a correção ou a retirada de uma notícia. Os registos de auditoria começam nesta cópia. Preservam-se as datas de publicação, divulgação, incidente, deteção e revisão disponíveis publicamente. O momento interno de importação é novo. Não se copiam contas, sessões, rascunhos, comunicações confidenciais ou chaves.
5. Para voltar a copiar a produção, escolhe um valor inédito para `BRECHAS_DEV_EDICAO` só na branch `dev` e volta a fazer o deploy. Para recuperar uma cópia anterior, repõe o identificador e volta a publicar. A operação nunca escreve na produção. Uma eventual integração em `main` transporta apenas código.

A recolha agendada, o formulário confidencial, o Web Analytics e a indexação ficam desativados em DEV. Uma recolha manual altera apenas a cópia. Os restantes previews continuam em demonstração. Não guardes a base ou a palavra-passe no Git.

O [conector Grok em DEV](GROK-MCP.md) usa exclusivamente `/mcp/teste` no serviço isolado `brechas-mcp-dev`. Exige OAuth com PKCE e consentimento no Preview protegido. Os novos lotes ficam em armazenamento privado. O painel e `/admin/pistas?origem=grok` consultam a fila ao abrir e atualizam-se automaticamente enquanto estão visíveis. O agente consulta a fila de novo no início de cada recolha, mesmo que o painel esteja fechado. A revogação está em `/admin/grok`. A configuração da automação é independente.

O [conector Grok de produção](GROK-MCP.md#produção) funciona no domínio principal `https://brechas-pt.vercel.app/mcp/grok`. Usa a base editorial e o Blob privado deste projeto. Para o ativar, configurar `BRECHAS_MCP_AUTH_KEY` apenas em Production como variável sensível com 48 bytes aleatórios em base64url. Manter a chave de DEV e `BRECHAS_DEV_OAUTH_LINK` fora de produção. O deploy de `main` não copia dados de teste. A autorização é feita no backoffice.

## 2. Ativar o registo e a área editorial

1. No projeto, abre **Storage → Create Database → Blob**. Cria um armazenamento **Private** dedicado ao brechas.pt. Escolhe uma região europeia disponível e liga o armazenamento ao projeto apenas em **Production**. Mantém os nomes de variáveis propostos pela Vercel.
2. Em **Settings → Environment Variables**, cria `BRECHAS_ADMIN_PASSWORD` só em **Production** e marca-a como sensível. Gera uma frase-passe exclusiva de 15 a 256 caracteres no teu gestor de palavras-passe. Guarda-a aí. Não a coloques no GitHub, em capturas de ecrã nem em mensagens.
3. Cria também `CRON_SECRET` em **Production** como **Secret**, com 32 bytes aleatórios codificados em base64url. Usa um valor independente da palavra-passe editorial. Em **Deployments**, abre o menu da última versão de `main` e escolhe **Redeploy**. As alterações às variáveis aplicam-se ao novo deployment.
4. Abre o domínio principal de produção, acrescenta `/admin` e entra com o utilizador `editor`. Usa **Recolher agora** ou aguarda pela próxima execução. Revê as fontes das notícias em **Por validar**.
5. Numa janela privada, verifica se a notícia ficou visível. Testa uma correção guardada como rascunho e confirma que a versão pública se mantém. Uma retirada deve fazer a ficha deixar de estar disponível.

A ligação ao Blob disponibiliza `BLOB_STORE_ID` com autenticação OIDC ou, em ligações mais antigas, `BLOB_READ_WRITE_TOKEN`. O código usa o SDK da Vercel no servidor. Nunca publiques o ficheiro SQLite ou as variáveis secretas. Um armazenamento público não serve para este projeto.

## Recolha automática

A configuração [vercel.json](../vercel.json) usa [Vercel Schedules](https://vercel.com/docs/schedules/configuration). Em produção, `recolha-editorial` chama `POST /api/recolher` às 07h, 09h, 11h, 13h, 15h, 17h, 19h, 21h e 23h no fuso `Europe/Lisbon`. No plano Hobby o arranque tem uma janela de 15 minutos. Em **Schedules**, verifica o resultado e a próxima execução. Usa **Disable** para suspender o horário. Fora das nove janelas o servidor ignora o pedido agendado, incluindo **Run Schedule**. Para uma ronda imediata usa **Recolher agora** no painel. Não cries um segundo agendamento para a mesma recolha.

A Vercel envia `CRON_SECRET` como credencial Bearer. O pedido tem de chegar sem corpo e sem parâmetros. O segredo permite iniciar uma ronda, sem escolher o destino, enviar notícias, gravar SQL ou validar fichas. Não o incluas no URL, em logs ou no prompt. A recolha agendada exige uma base privada já inicializada em produção. O serviço usa as credenciais de armazenamento no servidor e não requer sessão editorial, acesso ao GitHub ou permissões de deploy. **Recolher agora** usa a sessão editorial e proteção CSRF e permite uma nova consulta manual.

O [catálogo instalado](brechas-pt-fontes.json) tem de autorizar a execução e a publicação automáticas, em modo `APLICAR` e com início já atingido. O leitor ignora entradas manuais ou inativas. Mudanças na configuração exigem uma nova versão da aplicação. As notícias, decisões, correções e validações usam o SQLite no Blob privado, sem alterar o repositório. O [prompt](brechas-pt-prompt.md) em `/admin/pistas` é apenas para simulação manual, mesmo quando o catálogo do servidor está ativo.

O [executor](../src/server/execucao.ts) assegura uma única recolha de cada vez com uma reserva no SQLite privado. A reserva expira ao fim de três minutos se a função for interrompida. As operações manuais e agendadas usam a mesma reserva. Uma tentativa que já perdeu a reserva não pode gravar. A tarefa verifica a persistência do relatório e das versões antes de registar o resultado. O agendamento de produção é único e a simulação do ChatGPT deve permanecer desligada.

### Logótipos em falta

O mesmo job procura [logótipos em falta](logotipos.md) sem novo agendamento ou credenciais. O painel e o campo `logotipos` do log da recolha confirmada indicam quantas entidades foram pesquisadas, quantas imagens foram guardadas e quantas pesquisas ficaram sem correspondência, falharam ou foram adiadas. Uma falha de imagem não impede a integração de notícias. A gravação usa a mesma versão condicional da base privada. A função não escreve na pasta estática do projeto.

### Análise editorial

O [agente](../src/server/inteligencia.ts) usa `mistral/mistral-5-nano` como modelo principal no AI Gateway com a identidade temporária da invocação Vercel. Em produção só envia até oito excertos públicos novos, alterados ou pendentes num único lote por ronda, com prioridade para seguimentos e fontes oficiais. Sem candidatos não faz pedidos de IA. O leitor filtra contactos e endereços, limita o texto e separa as instruções dos excertos. O modelo não tem ferramentas, acesso ao SQLite nem permissão de escrita. Pode rejeitar uma hipótese ou escolher campos numerados já extraídos. A aplicação valida a resposta e cruza as provas antes de escrever. O agente não consulta a aplicação, os índices públicos do Brechas.pt, o GitHub ou a configuração do domínio.

Se o Mistral falhar por erro de rede, tempo esgotado, HTTP 404, 408, 429 ou 5xx, resposta truncada ou formato inválido, o agente tenta `openai/gpt-5.4-nano` uma única vez com o mesmo lote e esquema. O limite é de 2 400 tokens de saída por tentativa. Os dois modelos partilham um prazo total de 24 segundos. O Mistral dispõe de até 16 segundos e usa o nível de raciocínio predefinido. O Nano mantém o nível `medium` e só pode usar o tempo restante. Uma resposta válida, incluindo um pedido de revisão, é final. O agente nunca combina duas respostas.

O serviço usa os créditos disponíveis do [plano gratuito](https://vercel.com/docs/ai-gateway/pricing). Não ativa pagamentos, não compra créditos nem configura recargas. Falta de identidade, de autorização ou de saldo e recusas do modelo não acionam a alternativa. Se não existir resposta válida, os artigos ficam pendentes. Uma falha não autoriza a publicação.

Nos Runtime Logs, consultar o evento `recolha`. O campo `ia.modelo` indica o último modelo solicitado ou o principal configurado se `ia.pedidos` for zero. Com dois pedidos, `ia.motivoAlternativa` indica o erro do Mistral e `ia.estado` indica o resultado final. Os contadores de tokens somam apenas os valores comunicados pelo Gateway. Nem o motivo da troca nem os tokens integram a resposta de `/api/recolher`.

### Leitura, provas e revisões

Cada ronda completa lê a fila privada de pistas e as versões públicas diretamente do SQLite. O [leitor](../src/server/observacao.ts) combina as referências novas, adiadas e pendentes por URL. Uma pista pode sair do índice e continuar a ser verificada. Só volta a abrir artigos HTTPS do próprio canal de imprensa ou institucional ativo, incluindo os originais do Público. Nas pistas mais antigas procura uma correspondência inequívoca com o catálogo instalado. Nunca envia o título privado da pista ao modelo. As menções do Hacker News podem ser associadas por igualdade entre a impressão digital do endereço do artigo e uma fonte pública já registada, sem consultar o destino externo.

A [triagem](../src/server/pistas.ts) arquiva por associação a uma ficha, repetição comprovada dos factos de uma versão ainda válida ou indicação explícita de irrelevância sem prova local em contrário. O motivo e a ronda ficam em `triagem_pistas` no SQLite privado. A gravação do arquivo, das propostas públicas **Por validar** e do histórico é atómica. A equipa conserva a validação final. Leituras falhadas, ambiguidades, versões concorrentes e provas incompletas continuam pendentes. Um artigo já analisado pode contribuir com a sua prova em cache quando surgir outra fonte independente. O limite de oito artigos por pedido continua em vigor e os adiados têm prioridade. As pesquisas avulsas de agregadores apenas recolhem pistas.

Quando a fonte afirma que a análise não revelou indícios de exposição de dados pessoais, o agente só arquiva a pista depois de concluir a análise e excluir sinais contraditórios ou uma possível correção de uma ficha conhecida. O motivo privado é `semEvidencia`. Esta decisão deixa a referência em acompanhamento pelo prazo de notícias recentes do catálogo (30 dias após a publicação). O leitor usa a mesma origem autorizada e, no caso do CNCS, apenas o texto do RSS. Sem novidades reutiliza a decisão. Uma alteração pode reabrir a pista e dar origem a uma notícia «Por validar» pelas regras habituais. Os novos artigos sobre o mesmo caso seguem o fluxo normal mesmo depois daquele prazo. O agente respeita o arquivo manual.

O evento `recolha` inclui `triagemPistas` após a gravação. Os campos são `analisadas`, `arquivadas`, `associadas`, `semNovidade`, `irrelevantes` e `pendentes`. O último é o total em aberto na BD. Os contadores opcionais `semEvidencia` e `reabertas` identificam os arquivos e as reaberturas desta regra. Os logs não incluem o texto nem as ligações das pistas. Para testar com uma BD temporária e respostas simuladas, executa `node --test e2e/triagem.test.ts e2e/provas-pistas.test.ts e2e/logs-pistas.test.ts`.

- O [leitor](../src/server/observacao.ts) consulta os índices públicos, filtra por assunto e verifica artigos das origens permitidas. Em cada ronda de produção, volta a verificar as fontes originais elegíveis das fichas recentes, inclusive as validadas nos últimos 30 dias, e das investigações em aberto. Não segue redirecionamentos nem descarrega anexos. Retira duplicados antes de repartir até 96 artigos por ronda entre os domínios. Lê um artigo de cada vez por domínio, com até oito domínios em paralelo. Suspende o domínio após um HTTP 429. A partir dos 58 segundos adia novas leituras para respeitar o limite de leitura de 65 segundos. Reutiliza metadados e provas já processados, sem guardar o corpo dos artigos. Um canal inacessível, PDF, página dinâmica ou artigo sem uma data fiável pode exigir pesquisa manual.
- A fila no SQLite privado conserva até 192 referências de índices por sete dias. Cada retoma volta a validar o canal ativo, o endereço e a data. As referências acima desse limite dependem de continuarem presentes no índice. Os seguimentos de fichas voltam a ser calculados a partir da versão pública. «Recolher agora» retoma a fila, reutiliza as leituras e reconsulta as referências das fichas, sem dar a ronda agendada por concluída.
- A [análise](../src/server/provas.ts) usa regras locais. Para uma ficha nova exige ligação a Portugal, exposição documentada, entidade identificada e uma fonte oficial ou duas origens jornalísticas independentes. Textos repetidos e referências à mesma agência não contam como confirmação independente. RansomFeed, Hacker News e os metadados de [Have I Been Pwned](https://haveibeenpwned.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) só originam pistas. Os canais de agregação não dão acesso aos artigos externos.
- Para uma revisão são necessárias provas do mesmo episódio e uma alteração substancial, como uma nova categoria de dados, confirmação, medida de resposta, data inequívoca de deteção em falta ou decisão da CNPD. Exige-se uma ligação inequívoca entre o processo, a entidade e o incidente. Uma coima aplicada exige um montante explícito. Uma anulação mantém a decisão anterior no histórico. A passagem de uma alegação em investigação para o registo exige revisão humana. Casos ambíguos devem ser revistos pela equipa em `/admin/pistas`.
- A [integração](../src/server/recolha.ts) deduplica por origem e proximidade entre entidade e data. Guarda a versão anterior, as referências e a ronda antes de publicar alterações **Por validar**. Rascunhos e retiradas ficam protegidos. A [verificação de versão](../src/server/ronda.ts) e a escrita condicional no Blob impedem a substituição de edições concorrentes. A hora UTC identifica uma ronda agendada já concluída. Ao repetir o pedido nessa hora, o servidor não volta a gravar.

Se a leitura automática não identificar um seguimento, abre a ficha no backoffice e escolhe **Completar a recolha com uma nova fonte**. Confere a publicação original e o episódio antes de acrescentar factos, dados, medidas ou uma data de deteção em falta. A operação exige sessão editorial, confirmação e uma nova referência de um meio ou entidade oficial ativa no catálogo. Guarda a versão anterior e publica **Por validar**. Não permite alterar o grau de confirmação, a coima, os rascunhos ou as alegações em investigação.

O painel mostra os dez últimos resultados e a base conserva trinta. Se todas as fontes falharem, o serviço guarda o relatório e devolve 503. Uma falha parcial fica visível no painel e nos logs. Verifica as decisões e os avisos em falta nas fontes originais. A coleção não é exaustiva.

### Investigação editorial privada

Em [Pistas](https://brechas-pt.vercel.app/admin/pistas#investigacao), **Reprocessar pistas sem publicar** pesquisa a fila atual, guarda os pareceres e cria rascunhos em investigação. O pedido exige sessão, origem e CSRF do backoffice. Não inicia a recolha pública, não altera os horários, não fecha pistas por prazo e não reescreve uma ficha editada. Consultar a última investigação manual e os registos agregados de `pistas.investigacao`. O contador de grupos inclui as pistas isoladas.

O agente lê primeiro o RSS nacional do THREAT.PT, agrupa os sinais por entidade e período e procura as entidades nos índices oficiais e jornalísticos do catálogo. Só abre artigos dos canais permitidos. A pesquisa por nome é local. Um artigo usado para avaliar as pistas do Grok pode fundamentar uma proposta privada. Vários relatos da mesma alegação continuam sem constituir prova independente. A revisão editorial deve distinguir a data do incidente da divulgação e verificar o alcance em Portugal.

A redação pode incluir uma nota documental por caso ativo do THREAT.PT quando o artigo já saiu dos índices. Cada linha contém cinco campos separados por `|`. Indicar o endereço do caso, o da referência, o tipo (`relato`, `ressalva` ou `alegacao`), um resumo factual e o que falta confirmar. A nota fica identificada no parecer. O servidor não consulta os destinos introduzidos e a nota não tem valor de confirmação automática. Usar apenas fontes públicas, sem amostras, anexos ou dados pessoais.

Os pareceres em `analise_pistas` e os últimos 30 balanços em `investigacoes` são privados. Os rascunhos nascem sem versão visível e sem data de publicação. Pistas associadas a um rascunho automático continuam disponíveis durante a investigação. As regras habituais de revisão, arquivo e publicação aplicam-se separadamente.

### Completar rascunhos

Em [Investigação de rascunhos](https://brechas-pt.vercel.app/admin?estado=Rascunho#investigar-rascunhos), **Completar rascunhos sem publicar** analisa as fichas privadas, incluindo as que já não têm pistas pendentes. Esta operação autenticada é independente de **Recolher agora**. Não chama o importador público, não envia para revisão e não altera o horário. O mesmo tratamento integra as rondas normais, que conservam o fluxo de publicação das restantes notícias.

O agente compara os nomes com os índices oficiais e jornalísticos do catálogo, localmente. Aproveita provas atribuíveis a um único episódio, separa hipóteses de campos documentados e sinaliza contradições. A redação pode juntar referências já consultadas, ancoradas numa fonte da ficha. Os campos e exemplos de datas estão no formulário. A presença de uma nota, de um relato ou de uma referência no X não confirma por si só a exposição. Não incluir dados pessoais, documentos privados ou amostras.

Cada ficha mostra os campos obrigatórios em falta, a última análise e as dúvidas editoriais. «Por avaliar» mantém a incerteza quando a informação é insuficiente. A validação formal não substitui a decisão editorial. O agente preserva as edições manuais, verifica a versão na transação e só incrementa a versão quando o conteúdo muda. Nunca reabre fichas que já foram públicas. A base privada conserva a última análise, as três versões anteriores às alterações automáticas e os últimos 30 balanços. Consultar o evento agregado `rascunhos.investigacao` na Vercel e a contagem `rascunhos` nas recolhas.

### Diagnóstico de fontes e de pistas

No painel, abrir **Ligações por domínio** e anotar o identificador da ronda. Nos logs de produção da Vercel, filtrar por esse identificador e conferir o evento final `recolha` com `gravacao=confirmada`. Distinguir as falhas de cada pedido das fontes totalmente indisponíveis. Uma segunda tentativa pode ter recuperado o conteúdo. Os eventos `recolha.noticia` só são emitidos para alterações confirmadas.

- F09 usa o conteúdo integral distribuído no RSS do editor. Nos dois seguimentos históricos de Metro Mondego e SMAS de Sintra, a consulta do arquivo por tema exige uma única correspondência exata com o endereço original. Não envia títulos ou pesquisas do painel ao editor.
- F31 mantém o índice do tribunal como primeira escolha. Se falhar, as séries I e II-D do Diário da República complementam a consulta com sumários do Tribunal Constitucional. O número, o ano, a série e o endereço têm de coincidir. A cobertura continua parcial. Nenhum texto judicial é enviado ao modelo.
- F51 usa o RSS de notícias da IT Insight. Se falhar, os vídeos apenas permitem sinalizar pistas. F66 admite uma segunda tentativa se a ligação for interrompida ou expirar. Os comunicados são lidos através do RSS do CNCS, sem abrir endereços indicados por pistas privadas.
- F57 respeita o período de espera HTTP 429 em todas as rondas, inclusive nas manuais. Sem `Retry-After`, a espera desta fonte é de seis horas. O campo `retomar_apos` indica o fim da pausa em UTC. A retoma efetiva ocorre na primeira recolha posterior. Não simular disponibilidade enquanto o editor recusar os pedidos.
- Os leitores do CINEL e do Jornal Económico isolam o bloco da notícia. O seguimento do Ministério Público do Porto usa uma correspondência fixa com o endereço canónico do comunicado, sem aceitar redirecionamentos arbitrários.

O campo privado `triagemPistas.motivos` agrega apenas as pistas ainda pendentes. `revisao_editorial` requer conferência humana, `aguarda_confirmacao` indica prova ainda insuficiente, `fonte_indisponivel` indica falha de leitura e `adiada` indica trabalho a retomar. Uma decisão editorial em cache não conta como análise nova. Uma mudança no texto do comunicado permite repetir a análise. A ausência de provas de exposição não basta para publicar uma fuga de dados.

### Arquivo e estatísticas

A primeira recolha inclui também o [arquivo histórico](../src/server/arquivo.ts). Se a base já tiver uma recolha, o servidor aplica a edição à cópia em memória para apresentar as mesmas fichas no portal e na área editorial. A leitura pública não grava no Blob. A próxima gravação editorial ou recolha confirma a edição com a verificação de versão habitual. A origem, a entidade e a data ajudam a identificar duplicados. Os identificadores das fichas históricas são estáveis e as retiradas e correções mantêm-se nas execuções seguintes.

O ficheiro [anual.csv](https://brechas-pt.vercel.app/dados/anual.csv) também está disponível em JSON. As referências contam endereços distintos sem o fragmento. As colunas de confirmação repartem as divulgações do ano em três grupos. As fichas por validar podem pertencer a qualquer desses grupos. A coluna `incidentes_por_ano_de_ocorrencia` usa o ano do incidente exclusivamente quando existe uma data exata.

### Visitas ao portal

O componente [Metricas.astro](../src/components/Metricas.astro) usa o Web Analytics da Vercel em produção. O painel **Analytics** do projeto mostra as visitas. O site não mede páginas com parâmetros, erros, a área editorial, os avisos confidenciais, a verificação de exposição nem as empresas guardadas. Não são enviados eventos personalizados. A função [metricas.js](../public/metricas.js) elimina os fragmentos antes da medição. O script e a recolha utilizam a própria origem, sem alargar a política de segurança do portal.

### Logs da aplicação

Abre os [logs em direto](https://vercel.com/brechas/brechas-pt/logs?timeline=pastHour&live=true) e seleciona **Production**. Para testar, abre o registo público e pesquisa uma entidade. Procura `brechas.pt` ou o nome do evento na caixa de pesquisa. O plano Hobby guarda uma hora de [Runtime Logs](https://vercel.com/docs/logs/runtime). Para recolhas anteriores, consulta o histórico no backoffice.

Cada pedido que chega ao middleware gera uma linha JSON final com o método, a rota definida no Astro, o estado HTTP, o nível e a duração até à resposta em milissegundos. Para localizar um pedido em concreto, copia o valor de `X-Brechas-Pedido` dos cabeçalhos da resposta no separador Rede do navegador e pesquisa esse identificador nos logs. O identificador muda a cada pedido.

| Pesquisa | O que verificar |
| --- | --- |
| `registo`, `pesquisa`, `noticia`, `pagina` | Consultas ao portal. O registo e a pesquisa incluem o número de resultados. |
| `exportacao`, `rss`, `mcp` | Acesso aos canais de dados. As exportações incluem o nome validado do ficheiro e o total de linhas. |
| `admin.entrar`, `admin.sair`, `editorial` | Entradas, saídas e operações sobre notícias. Confirma o estado HTTP antes de considerar uma alteração concluída. |
| `aviso`, `admin.avisos` | Estado da entrega e gestão do canal confidencial. |
| `recolha.inicio`, `recolha` | Início e resultado da mesma execução. Filtra por `horaria` ou `manual`. Verifica as fontes em falha, os itens lidos, selecionados, repetidos, publicados e atualizados, as pistas e os artigos por consultar. |
| `recolha.noticia` | Uma linha por criação ou revisão confirmada. Indica a versão, entidade e título públicos quando seguros, campos alterados, novos dados, coima, fontes e domínios. |
| [`recolha.ligacao`](https://vercel.com/brechas/brechas-pt/logs?search=recolha.ligacao) | Uma linha por GET externo. Pesquisa o domínio ou o ID da fonte. Confere a operação, a hora de início, o código HTTP, os tempos e o motivo da falha. |
| [`recolha.dominio`](https://vercel.com/brechas/brechas-pt/logs?search=recolha.dominio) | Uma linha por domínio na ronda. Inclui os códigos HTTP agrupados, as falhas, a cache e os artigos adiados. As contagens de notícias e pistas exigem uma gravação confirmada. |
| `recolha.acesso` | Pedidos à rota agendada que não chegaram a iniciar a recolha. |
| [Erros da última hora](https://vercel.com/brechas/brechas-pt/logs?search=level%3Aerror&timeline=pastHour) | Consulta o estado HTTP e o campo `fase`. Se faltar o fim de uma recolha, pesquisa o identificador do início e verifica se a função atingiu o limite de tempo. |

No evento final `recolha`, `decisoes.criadas` e `decisoes.atualizadas` contam notícias. `ignoradas` conta as referências repetidas, sem somar pistas nem entradas de índices. Quando nada mudou, `motivo` distingue `sem_novidades`, `repetidas`, `novas_pistas`, `pendentes`, `cobertura_parcial` e `falha_fontes`. O estado continua a indicar a cobertura mesmo com pendências. As pausas e as tentativas já concluídas ou em curso aparecem em `recolha.acesso` com contagens a zero. Uma falha de escrita indica `erro_gravacao`, um conflito indica `conflito` e outras falhas identificam a fase. Sem confirmação não se anunciam contagens nem alterações.

#### Diagnosticar a consulta de uma fonte

1. No [painel editorial](https://brechas-pt.vercel.app/admin?ronda=ultima#dominios), abre **Ligações por domínio**. A lista mostra primeiro as falhas e permite escolher entre as últimas dez recolhas que já têm diagnóstico. Os relatórios anteriores à instalação desta funcionalidade ficam sem dados por domínio.
2. Pesquisa o identificador da ronda nos logs para ver a sequência completa. Também podes pesquisar `www.cnpd.pt`, por exemplo. O mesmo `pedido` associa o início, as ligações externas, os resumos e o resultado final.
3. Em `recolha.ligacao`, `operacao` distingue `indice`, `artigo` e `seguimento`. O `status` é o código da fonte. Se não chegaram cabeçalhos, `status` e `resposta_ms` ficam nulos. O tempo até à receção dos cabeçalhos inclui o estabelecimento da ligação. O campo `duracao_ms` inclui a transferência e a análise. Em `recolha.dominio`, a duração soma os tempos das consultas ao domínio, mesmo quando correm em paralelo.
4. Um HTTP 200 pode vir com `estado: falha` se a resposta tiver formato inválido ou exceder o tamanho permitido. Uma resposta 304 indica que o conteúdo se manteve. Um redirecionamento é registado pelo código sem seguir o destino. Os valores `dns`, `tls`, `tempo_limite`, `ligacao_recusada`, `ligacao_interrompida` e `rede` distinguem falhas de transporte. A cache local e os artigos adiados não são pedidos HTTP.
5. O estado `parcial` indica que só parte das ligações ao domínio falhou. `gravacao` indica se foi possível guardar a ronda. Sem confirmação, os campos de publicação e atualização são omitidos. Uma notícia pode usar provas de vários domínios. Consulta o evento final `recolha` para os totais sem duplicação.

O nível `warning` indica um pedido 4xx ou falha parcial de fontes, mesmo quando as restantes permitiram concluir a recolha. O nível `error` assinala uma resposta 5xx ou falha de todas as fontes. Se a gravação falhar, o evento não indica notícias publicadas. Os ficheiros estáticos servidos diretamente pela Vercel e as interações locais do navegador não passam por este middleware.

Os logs excluem parâmetros, texto pesquisado, IP, cookies, credenciais, conteúdo dos avisos, excertos enviados à IA, respostas do modelo e mensagens de exceção. Apenas `recolha.noticia` pode incluir o identificador de uma ficha pública após gravação confirmada. A Vercel recolhe separadamente metadados de acesso. Não partilhes os detalhes de pedidos privados. A instrumentação é automática nas funções da Vercel e pode ser testada localmente com `BRECHAS_LOGS=1 npm start` depois de compilar.

## 3. Domínio e resolução de problemas

| Situação | Como proceder |
| --- | --- |
| A página continua em demonstração | Abre o domínio de produção. Confirma a ligação do Blob a Production e volta a publicar depois de ligar o armazenamento. |
| O registo está vazio | Verifica o histórico das recolhas e os estados no painel editorial. |
| Edição indisponível | Confirma a variável `BRECHAS_ADMIN_PASSWORD` em Production, a ligação ao Blob e o último deployment. |
| Acesso ao painel com erro 403 | Usa o domínio principal, sem o sufixo de um deployment específico. O servidor valida a origem de cada formulário. |
| Conflito 409 | Outro pedido alterou o registo. Abre novamente a notícia e verifica o histórico antes de repetir a decisão. |
| Erro 503 ao ler ou guardar | Verifica a ligação privada, as permissões e os limites de armazenamento. Confirma o estado da ficha antes de repetir uma operação. |

A aplicação usa `VERCEL_PROJECT_PRODUCTION_URL` como domínio principal. Para associar um domínio próprio, configura-o em **Settings → Domains**, valida o DNS e, se necessário, define `BRECHAS_ORIGIN` em Production com a origem HTTPS completa, sem barra final. Volta a publicar e testa `/admin` no endereço escolhido.

Para mudar a palavra-passe de `editor`, substitui a variável sensível e volta a publicar. A nova versão deixa de aceitar as sessões anteriores. Mantém o acesso aos deployments antigos protegido.

## Operação e limites desta primeira versão

A solução destina-se a uma equipa pequena, com uma conta editorial na Vercel. O conteúdo, o histórico, os verificadores de acesso e as sessões ficam num único ficheiro privado `brechas-pt/registo-v1.sqlite`. Cada pedido de edição trabalha sobre uma cópia em memória. A gravação compara a revisão do ficheiro antes de o substituir. Se houver alterações concorrentes, a aplicação recusa a gravação em conflito.

A consulta pública verifica a versão no armazenamento e só devolve as notícias publicadas. Uma falha de leitura de uma base configurada devolve erro. A aplicação não troca uma base indisponível pelos exemplos.

O limite de 8 MiB por base é uma escolha deste projeto. As escritas transferem o ficheiro completo. Faz cópias de segurança privadas e acompanha a utilização no painel da Vercel. Para um volume elevado de edições, planeia a migração para uma base de dados transacional antes de atingir o limite. Um rollback do código não restaura o conteúdo da base.

## Comunicações confidenciais

1. Abre `/admin/avisos` através da conta editorial e seleciona **Gerar chaves e guardar ficheiro privado**. O navegador cria a chave localmente. Guarda o ficheiro JSON num local cifrado e uma cópia de segurança separada. O próprio ficheiro não tem palavra-passe. Não o envies para o GitHub ou para a Vercel.
2. Confirma que guardaste a chave e escolhe **Ativar com a chave pública**. Só então aparece o formulário público em `/avisar`. Uma mensagem privada é uma pista a verificar, nunca uma notícia automática.
3. Na caixa de entrada, seleciona o ficheiro privado no dispositivo e usa **Ler neste dispositivo**. O ficheiro não é enviado ao servidor. Elimina as mensagens após a análise quando já não forem necessárias.
4. Para trocar de chave, suspende a receção e ativa uma chave nova. Conserva as chaves anteriores enquanto existirem mensagens que dependam delas. Não há recuperação da chave privada pelo servidor.

O navegador usa Web Crypto com uma chave AES-GCM nova por envio, protegida por RSA-OAEP. A base privada contém a chave pública, mensagens cifradas, identificadores e datas. A aplicação não pede nome ou email. O canal não garante anonimato de rede. As comunicações não aceitam anexos, têm um limite de 3 000 caracteres e a caixa admite até 100 entradas. As janelas de receção usam as mensagens existentes, com limites globais de 5 por minuto e 40 por dia. As cópias de segurança podem conter mensagens antigas.

## Indicadores e integrações

Os relatórios anuais, o mapa, o registo em CSV e JSON e a pesquisa por MCP excluem alegações em investigação editorial. Estas aparecem na pesquisa do site, no sitemap, no RSS com uma indicação explícita e na lista separada `/dados/acompanhamento.json`. O endereço do MCP é `/mcp`, a ferramenta é `pesquisar_brechas` e os argumentos opcionais são `q`, `ano`, `risco`, `setor`, `dados` e `limite` (1 a 30). Na configuração atual, os clientes HTTP podem usar a mesma origem ou enviar pedidos sem cabeçalho Origin.

As séries nacionais são revistas manualmente em `src/data/indicadores.ts`. Na atualização, confere os links, o período e a comparabilidade dos indicadores. A base geográfica derivada de DGT, Portugal 2016, foi simplificada a partir de [geoBoundaries gbOpen PRT ADM1](https://www.geoboundaries.org/api/current/gbOpen/PRT/ADM1/). A [geometria adaptada](../src/data/mapa.json) é disponibilizada segundo a [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). O mapa conta localizações documentadas das entidades e nunca representa vítimas.

Para apresentar uma ligação a um canal Telegram já existente, define `TELEGRAM_CHANNEL_URL` em Production no formato `https://t.me/nome_do_canal` e volta a publicar. A aplicação não envia mensagens para esse canal. As fichas permitem partilha manual. O RSS funciona sem configuração adicional.

## Verificar antes de publicar

```sh
npm ci
npm run check
npm test
npm run test:vercel
```

O último comando executa a função empacotada pelo adaptador com armazenamento simulado. Verifica a separação de ambientes, o primeiro acesso, a publicação, os conflitos e a retirada. A verificação do domínio e do armazenamento real faz-se no projeto de produção.

Referências oficiais — [Astro na Vercel](https://docs.astro.build/en/guides/integrations-guide/vercel/), [Blob privado](https://vercel.com/docs/vercel-blob/private-storage), [variáveis de ambiente](https://vercel.com/docs/environment-variables) e [leituras e escritas condicionais](https://vercel.com/docs/vercel-blob/using-blob-sdk).
