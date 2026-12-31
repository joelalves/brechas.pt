# Pistas do Grok em DEV

## Ligação

No Grok, usar apenas **Brechas.pt Teste** com Streamable HTTP e OAuth. O serviço de receção tem um único recurso. A aplicação principal conserva a pesquisa pública de notícias, que não aceita pistas.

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

## Controlo de acesso

O URL e os metadados de descoberta são públicos. Para emitir um código, o backoffice de DEV exige uma sessão de editor, o formulário do pedido e consentimento. O serviço confirma o cliente, o endereço de retorno e a prova PKCE. Cada pedido MCP exige um token de acesso válido, presente no registo privado e dentro do prazo.

No projeto isolado `brechas-mcp-dev`, configurar `BRECHAS_MCP_AUTH_KEY` como segredo da Vercel apenas para o ambiente que serve o domínio estável. Usar 48 bytes aleatórios codificados em base64url, distintos de `BRECHAS_DEV_OAUTH_LINK`. A primeira chave assina os novos códigos e tokens OAuth. A segunda autentica as decisões e as leituras entre servidores. Nunca copiar estas chaves para o Grok, o repositório, os logs ou um URL. O serviço recusa a autenticação se a chave dedicada faltar, tiver formato inválido ou coincidir com a chave da ponte.

A sessão já aprovada na versão anterior conserva o prazo original. A primeira renovação válida passa para a chave dedicada, sem prolongar o consentimento. A compatibilidade com acessos antigos termina até à 01h00 UTC de 1 de janeiro de 2027 e com a renovação antiga até às 00h00 UTC de 31 de janeiro de 2027. Para cortar o acesso de imediato, revogar no backoffice. Se for preciso substituir a chave, revogar a ligação, atualizar o segredo apenas no serviço isolado, voltar a fazer o deploy e autorizar novamente o conector.

## Receção e confirmação

- Enviar de zero a cinco pistas por pedido. Utilizar vários lotes para mais pistas. O [esquema](../src/server/grok-pistas.ts) exige referências públicas diretas, ligação a Portugal, datas elegíveis e revisão editorial. Omitir dados pessoais, amostras e segredos. Um erro de validação rejeita o lote inteiro.
- `dry_run=false` guarda. O valor por omissão é `true` e apenas simula. A lista vazia não cria registos.
- O serviço guarda as pistas validadas, incluindo fontes normalizadas e contexto, instante e identificador da execução se indicado. A área privada `fila-v2/` do Blob de `brechas-mcp-dev` conserva blocos de 24 lotes sem prazo de eliminação configurado pela aplicação. Nenhum lote novo utiliza a área temporária do ensaio anterior.
- O serviço confirma a escrita por releitura. `environment=test`, `stage=dev`, `test_id` identifica a ligação, `verified` e `read_back` dizem respeito à persistência. `published` é sempre zero. Se a resposta se perder, repetir o mesmo lote.
- `inserted` conta versões novas. O índice de deduplicação cobre as 4096 versões mais recentes e ignora mudanças no identificador da execução. Uma referência que traga informação nova pode gerar uma nova versão no diário. A fila editorial usa a URL principal normalizada como identidade. Mantém a versão mais recente da pista aberta e respeita arquivos e associações existentes.

## Verificação pelo agente

Em [Pistas do backoffice DEV](https://brechas-pt-git-dev-brechas.vercel.app/admin/pistas#grok), escolher **Sincronizar e verificar pistas do Grok**. O Preview não agenda recolhas. Se ficar indisponível, os lotes confirmados continuam no serviço de receção.

A aplicação de DEV consulta os novos blocos através de um pedido privado assinado entre servidores. A operação de leitura exige a credencial própria dos servidores e rejeita tokens do conector. A atualização de `pistas`, `triagem_pistas`, `grok_contexto_v2` e `grok_cursor_v2` é transacional. Cada ronda lê até três blocos. Quando sobrarem lotes, repetir a sincronização. O ensaio anterior continua separado e só de leitura.

O agente usa o título, a organização e as referências para orientar a pesquisa. Só considera evidência obtida pelo próprio leitor em fontes permitidas. O agente não abre ligações ao X nem aceita a classificação do Grok como prova. As conclusões ficam em `verificacoes_grok`, visíveis junto das pistas. Uma confirmação oficial ou fontes jornalísticas independentes continuam sujeitas a revisão humana. A ação não cria notícias, não publica nem altera fichas.

## Testes e operação

1. Correr `npm run check`, `npm test`, `npm run test:vercel` e `node scripts/build-grok-dev.mjs`. O build do Preview dev exercita o agente com SQLite em memória, dados fictícios e respostas simuladas, sem credenciais.
2. O serviço de DEV tem publicação separada a partir dos três ficheiros gerados em `.vercel/grok-dev`. A ligação entre os dois serviços utiliza a configuração de DEV já existente. Preservar a proteção do Preview.
3. Para um teste real, usar o [pedido manual](GROK-TESTE.txt) e verificar no serviço de receção os eventos `mcp.grok.dev` da rota `/mcp/teste`. Conferir `fila_guardada`, `recebidas`, `inseridas`, `repetidas` e `relidas`. Um HTTP 200 pode conter erro da ferramenta.
4. Sincronizar no backoffice e comparar os contadores `grok` e `verificacaoGrok` dos logs de Preview com os resultados em cada cartão. Em caso de indisponibilidade, repetir mais tarde. A aplicação não escreve conteúdos, URLs das pistas nem credenciais nos logs.
