# Pistas do Grok

## Produção

Em **Connect Apps → Add MCP Server**, ligar apenas a entrada de produção para o envio real. A pesquisa pública em `/mcp` não disponibiliza a ferramenta de receção. A autorização e o histórico de DEV continuam isolados.

| Campo | Valor |
| --- | --- |
| Nome | Brechas.pt Pistas |
| Server URL | `https://brechas-pt.vercel.app/mcp/grok` |
| Transporte | Streamable HTTP |
| Headers e Client Secret | Deixar vazios |
| Autenticação | OAuth com PKCE S256 e descoberta automática |
| Scope | `leads:submit` |
| Client ID se o Grok pedir configuração manual | `brechas-grok` |
| Autorização | `https://brechas-pt.vercel.app/oauth/authorize` |
| Token | `https://brechas-pt.vercel.app/oauth/token` |
| Retorno do Grok | `https://grok.com/connectors-oauth-exchange-code/` |

1. Na janela de autorização, escolher **Continuar para o backoffice**, iniciar sessão como editor e confirmar **Autorizar gravação e análise em produção**. Cada nova autorização substitui a anterior. O token dura até uma hora e pode ser renovado durante 30 dias se o cliente suportar a renovação. Para interromper o acesso, [revogar no backoffice](https://brechas-pt.vercel.app/admin/grok).
2. Executar [um teste manual com notícias reais](GROK-PRODUCAO.txt). A única ferramenta é `submeter_pistas_grok`. Aceita até cinco pistas por pedido. O conector pode enviar pistas mas não pode ler a fila ou publicar. A simulação usa `dry_run=true` e não escreve. Para gravar, passar `dry_run=false`.
3. Conferir `environment=production`, `published=0` e os contadores. Num lote não vazio gravado, `verified=true` e `read_back` confirmam a persistência das versões distintas, incluindo repetições já registadas. `inserted` conta apenas as versões novas. Um lote vazio devolve `verified=false` e `read_back=null`. O recibo não comprova o incidente nem a análise pelo agente. Na Vercel, consultar os eventos `mcp.grok` e o estado `fila_guardada`, `fila_simulacao` ou `fila_vazia`.
4. Abrir as [pistas de produção](https://brechas-pt.vercel.app/admin/pistas?origem=grok#pendentes). O painel consulta o diário ao abrir e, quando visível, a cada 15 segundos. O agente sincroniza mesmo com o painel fechado, no início da próxima recolha. **Verificar agora** faz apenas a análise privada. Consultar o parecer e as referências em cada pista. Os logs da verificação manual agregam os códigos HTTP e falhas por domínio em `consultaGrok`.

O próprio projeto `brechas-pt` guarda cada versão distinta no Blob privado em `brechas-pt/grok/fila-v2/`. O agente e o backoffice leem o diário internamente e atualizam as tabelas da base editorial SQLite numa transação com o cursor. A fila respeita referências já associadas e arquivos. O ficheiro privado `brechas-pt/grok/oauth-v1.json` guarda o estado do consentimento. Não se importam lotes de DEV.

Em Production, configurar `BRECHAS_MCP_AUTH_KEY` como variável sensível gerada com 48 bytes aleatórios em base64url, exclusiva deste projeto e ambiente. Nunca a enviar para o Grok. Para substituir a chave, revogar o acesso, alterar a variável, voltar a fazer deploy de produção e autorizar novamente. A automação do Grok e os horários de recolha são independentes da configuração deste conector.

## Prazo e arquivo das pistas do Grok

O prazo é de **14 dias completos (336 horas)** desde a primeira receção da referência principal pelo MCP. A data da notícia e a primeira visita ao painel não afetam o prazo. O mesmo endereço normalizado conserva a data inicial, mesmo que o título ou o resumo mudem. Para sinais anteriores a esta versão usa-se o instante de receção já guardado.

A primeira recolha completa a partir desse limite verifica a pista novamente. Se só houver falta de confirmação, indisponibilidade da fonte ou adiamento, o agente arquiva a pista. Provas oficiais, indícios parciais, confirmação cruzada, desmentidos e contradições ficam para revisão humana. Uma falha posterior na fonte não anula um parecer relevante anterior. Uma correção recebida durante a leitura invalida o parecer desatualizado e aguarda nova análise. **Verificar agora** continua a guardar apenas o parecer privado.

- Nos [pendentes](https://brechas-pt.vercel.app/admin/pistas?origem=grok#pendentes), cada pista mostra a primeira receção e o limite ou a indicação de revisão editorial.
- O [arquivo por prazo](https://brechas-pt.vercel.app/admin/pistas?origem=grok&arquivo=prazo#pendentes) permite consultar o conteúdo, as fontes e o resultado final. O arquivo mantém o histórico privado e impede que o mesmo endereço reabra por reenvio.
- A operação é transacional. O motivo fica em `triagem_pistas.motivo` como `prazoGrok` e o relatório e os logs apresentam a contagem em `triagemPistas.prazoGrok` quando há arquivos desse tipo. O prazo não se aplica a canais diferentes do Grok.
- Esta regra não cria nem atualiza notícias e não altera o agendamento. Em DEV, os testes avançam o relógio de uma base em memória com sinais fictícios, sem alterar a data dos dados reais.

## Ensaio isolado em DEV

Para testar em DEV, usar **Brechas.pt Teste** com Streamable HTTP e OAuth. O serviço de receção tem um único recurso. A aplicação principal conserva a pesquisa pública de notícias, que não aceita pistas.

| Campo | Valor |
| --- | --- |
| Server URL | `https://brechas-mcp-dev.vercel.app/mcp/teste` |
| Headers | Vazios |
| Scope | `leads:test` |
| Ferramenta | `submeter_pistas_grok` |
| Autorização | `https://brechas-mcp-dev.vercel.app/oauth/authorize` |
| Token | `https://brechas-mcp-dev.vercel.app/oauth/token` |
| Client ID manual | `brechas-grok-dev` |
| Segurança | PKCE S256, sem segredo de cliente |

Voltar a ligar o conector e escolher **Autorizar gravação e análise em DEV** no Preview protegido. Só o consentimento novo permite gravações persistentes. É possível revogar o acesso em [Conector Grok](https://brechas-pt-git-dev-brechas.vercel.app/admin/grok). O acesso dura até uma hora. Se o cliente usar o token de renovação, o serviço roda esse token até ao limite de 30 dias da autorização. Uma nova autorização substitui a anterior.

A automação do Grok é externa. Este projeto não cria nem altera tarefas. O modelo antigo em GROK-TAREFA-DEV.txt é histórico e não deve ser utilizado com a nova versão.

### Controlo de acesso em DEV

O URL e os metadados de descoberta são públicos. Para emitir um código, o backoffice de DEV exige uma sessão de editor, o formulário do pedido e consentimento. O serviço confirma o cliente, o endereço de retorno e a prova PKCE. Cada pedido MCP exige um token de acesso válido, presente no registo privado e dentro do prazo.

No projeto isolado `brechas-mcp-dev`, configurar `BRECHAS_MCP_AUTH_KEY` como segredo da Vercel apenas para o ambiente que serve o domínio estável. Usar 48 bytes aleatórios codificados em base64url, distintos de `BRECHAS_DEV_OAUTH_LINK`. A primeira chave assina os novos códigos e tokens OAuth. A segunda autentica as decisões e as leituras entre servidores. Nunca copiar estas chaves para o Grok, o repositório, os logs ou um URL. O serviço recusa a autenticação se a chave dedicada faltar, tiver formato inválido ou coincidir com a chave da ponte.

A sessão já aprovada na versão anterior conserva o prazo original. A primeira renovação válida passa para a chave dedicada, sem prolongar o consentimento. A compatibilidade com acessos antigos termina até à 01h00 UTC de 1 de janeiro de 2027 e com a renovação antiga até às 00h00 UTC de 31 de janeiro de 2027. Para cortar o acesso de imediato, revogar no backoffice. Se for preciso substituir a chave, revogar a ligação, atualizar o segredo apenas no serviço isolado, voltar a fazer o deploy e autorizar novamente o conector.

### Receção e confirmação em DEV

- Enviar de zero a cinco pistas por pedido. Utilizar vários lotes para mais pistas. O [esquema](../src/server/grok-pistas.ts) exige referências públicas diretas, ligação a Portugal, datas elegíveis e revisão editorial. Omitir dados pessoais, amostras e segredos. Um erro de validação rejeita o lote inteiro.
- `dry_run=false` guarda. O valor por omissão é `true` e apenas simula. A lista vazia não cria registos.
- O serviço guarda as pistas validadas, incluindo fontes normalizadas e contexto, instante e identificador da execução se indicado. A área privada `fila-v2/` do Blob de `brechas-mcp-dev` conserva blocos de 24 lotes sem prazo de eliminação configurado pela aplicação. Nenhum lote novo utiliza a área temporária do ensaio anterior.
- O serviço confirma a escrita por releitura. `environment=test`, `stage=dev`, `test_id` identifica a ligação, `verified` e `read_back` dizem respeito à persistência. `published` é sempre zero. Se a resposta se perder, repetir o mesmo lote.
- `inserted` conta versões novas. O índice de deduplicação cobre as 4096 versões mais recentes e ignora mudanças no identificador da execução. Uma referência que traga informação nova pode gerar uma nova versão no diário. A fila editorial usa a URL principal normalizada como identidade. Mantém a versão mais recente da pista aberta e respeita arquivos e associações existentes.

### Verificação pelo agente em DEV

O [painel de DEV](https://brechas-pt-git-dev-brechas.vercel.app/admin) e a [lista de pistas do Grok](https://brechas-pt-git-dev-brechas.vercel.app/admin/pistas?origem=grok#pendentes) consultam a fila privada ao abrir. O filtro Grok mostra primeiro as entregas mais recentes, mesmo quando a publicação original é antiga. A página visível procura alterações a cada 15 segundos e ao voltar ao separador. Conserva a última lista disponível em caso de falha.

O painel lê os novos blocos com um pedido assinado entre servidores. A operação de leitura exige a credencial própria dos servidores e rejeita tokens do conector. O GET mostra as novidades na cópia em memória. A página confirma a atualização com um POST automático protegido pela sessão e pelo token CSRF. A atualização de `pistas`, `triagem_pistas`, `grok_contexto_v2` e `grok_cursor_v2` é transacional. Cada pedido do painel lê até três blocos e retoma automaticamente se houver mais. O ensaio anterior continua separado e só de leitura.

Com o painel fechado, cada entrega continua guardada na fila do MCP. Ao iniciar uma recolha o agente consulta essa fila antes de escolher as pistas, mesmo sem visitas ao backoffice. A leitura tem um limite de 12 blocos por ronda e deixa o excedente na fila. Se uma pista for corrigida durante a pesquisa, a versão nova aguarda a recolha seguinte. O Preview não agenda recolhas. **Recolher agora** inicia a ronda normal em DEV. **Verificar agora** antecipa apenas a pesquisa privada do Grok.

O agente usa o título, a organização e as referências para orientar a pesquisa. Só considera evidência obtida pelo próprio leitor em fontes permitidas. A classificação do Grok, o X e o THREAT.PT não contam como prova independente. As conclusões ficam em `verificacoes_grok`, visíveis junto das pistas. Uma confirmação oficial ou fontes jornalísticas independentes continuam sujeitas a revisão humana. A sincronização e a verificação privada não publicam notícias nem alteram fichas.

### Fontes e associações privadas em DEV

O agente lê o [RSS do THREAT.PT para Portugal](https://threat.pt/feed/pt/portugal.xml). A recolha normal guarda como pistas privadas o título, a data e a ligação aos casos dos últimos 30 dias. A verificação privada só procura referências relacionadas com as pistas já recebidas. O MCP de teste admite ligações HTTPS diretas a casos em `threat.pt/pt/ciberataques/`, sem parâmetros ou fragmentos.

O Grok continua a descobrir publicações no X, incluindo as da DailyDarkWeb. O agente consulta a disponibilidade de posts conhecidos pelo ID no [oEmbed do X](https://docs.x.com/x-for-websites/oembed-api). Verifica a correspondência do ID e descarta o HTML e as ligações do post. Cada ronda consulta até oito posts e assinala os adiados ou indisponíveis. O diagnóstico no painel de DEV permite testar ambos os canais sem guardar uma pista.

O painel mostra as [associações privadas](https://brechas-pt-git-dev-brechas.vercel.app/admin/pistas?arquivo=associadas#pendentes) e o motivo de cada ligação. O agente recalcula a relação no momento da importação e da verificação do Grok e na triagem da recolha normal. Procura primeiro uma referência inequívoca na ficha. Para ligar por contexto exige uma única entidade compatível, datas de divulgação com uma diferença máxima de três dias e dois detalhes do incidente em comum, ou um detalhe com a mesma data de incidente. Compara o nome da entidade e do serviço com o título, a descrição factual e os tipos de dados registados na ficha. Datas de incidente contraditórias impedem essa ligação. Se várias fichas forem possíveis, a decisão fica para o editor.

As relações ficam na tabela privada `associacoes_pistas` e aparecem também nos rascunhos. Não alteram os textos, as fontes públicas, o estado das notícias nem a regra dos 14 dias. As fichas rejeitadas ou retiradas ficam excluídas.

### Testes e operação em DEV

1. Correr `npm run check`, `npm test`, `npm run test:vercel` e `node scripts/build-grok-dev.mjs`. O build do Preview dev exercita o agente com SQLite em memória, dados fictícios e respostas simuladas, sem credenciais. Depois de preparar a base privada, o build atualiza a fila de DEV e regista apenas contagens após nova leitura.
2. O serviço de DEV tem publicação separada a partir dos três ficheiros gerados em `.vercel/grok-dev`. A ligação entre os dois serviços utiliza a configuração de DEV já existente. Preservar a proteção do Preview.
3. Para um teste real, usar o [pedido manual](GROK-TESTE.txt) e verificar no serviço de receção os eventos `mcp.grok.dev` da rota `/mcp/teste`. Conferir `fila_guardada`, `recebidas`, `inseridas`, `repetidas` e `relidas`. Um HTTP 200 pode conter erro da ferramenta.
4. Conferir a entrada automática no painel e, após a recolha, comparar os contadores `grok` e `verificacaoGrok` dos logs do Preview com os resultados em cada cartão. A aplicação não escreve conteúdos, URLs das pistas nem credenciais nos logs.
