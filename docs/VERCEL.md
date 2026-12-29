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

## 2. Ativar o registo e a área editorial

1. No projeto, abre **Storage → Create Database → Blob**. Cria um armazenamento **Private** dedicado ao brechas.pt. Escolhe uma região europeia disponível e liga o armazenamento ao projeto apenas em **Production**. Mantém os nomes de variáveis propostos pela Vercel.
2. Em **Settings → Environment Variables**, cria `BRECHAS_ADMIN_PASSWORD` só em **Production** e marca-a como sensível. Gera uma frase-passe exclusiva de 15 a 256 caracteres no teu gestor de palavras-passe. Guarda-a aí. Não a coloques no GitHub, em capturas de ecrã nem em mensagens.
3. Cria também `CRON_SECRET` em **Production** como **Secret**, com 32 bytes aleatórios codificados em base64url. Usa um valor independente da palavra-passe editorial. Em **Deployments**, abre o menu da última versão de `main` e escolhe **Redeploy**. As alterações às variáveis aplicam-se ao novo deployment.
4. Abre o domínio principal de produção, acrescenta `/admin` e entra com o utilizador `editor`. Usa **Recolher agora** ou aguarda pela execução diária. Revê as fontes das notícias em **Por validar**.
5. Numa janela privada, verifica se a notícia ficou visível. Testa uma correção guardada como rascunho e confirma que a versão pública se mantém. Uma retirada deve fazer a ficha deixar de estar disponível.

A ligação ao Blob disponibiliza `BLOB_STORE_ID` com autenticação OIDC ou, em ligações mais antigas, `BLOB_READ_WRITE_TOKEN`. O código usa o SDK da Vercel no servidor. Nunca publiques o ficheiro SQLite ou as variáveis secretas. Um armazenamento público não serve para este projeto.

## Recolha diária

A [configuração do projeto](../vercel.json) agenda `GET /api/recolher` às 07h UTC. No plano Hobby a execução pode ocorrer em qualquer minuto dessa hora. Depois da publicação confirma o agendamento em **Settings → Cron Jobs**. A Vercel envia a credencial no cabeçalho Authorization. A rota recusa chamadas sem a credencial, fora de produção ou sem armazenamento e edição configurados. Nunca incluas o segredo num URL. A execução manual usa a sessão editorial e a proteção CSRF.

A recolha diária consulta 15 canais. Dez feeds RSS e um catálogo público podem originar fichas automáticas. Os endereços fixos e regras estão em [fontes.ts](../src/server/fontes.ts). O leitor só consulta esses endereços. Aceita artigos recentes, até 30 dias, com entidade identificável, ligação a Portugal e sinais de exposição de dados. Exclui indícios de desmentido, perguntas e suspeitas sem suporte. Os domínios .pt do [Have I Been Pwned](https://haveibeenpwned.com/) podem incluir incidentes históricos. Os metadados são adaptados ao abrigo da [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). O processo não procura emails, não copia artigos e não descarrega dados divulgados.

Os outros quatro canais, em [pistas.ts](../src/server/pistas.ts), fornecem pistas privadas. Os dois feeds do RansomFeed partilham o ID da alegação e o canal completo inclui o país. O RSS do Hacker News e a API da Algolia partilham o ID da discussão. A seleção exige um indício de incidente e uma referência a Portugal no título ou no domínio do artigo. Os pedidos de rede usam apenas os canais configurados. Os links externos dos artigos, comentários e imagens não são seguidos.

Em `/admin/pistas`, verifica cada grupo de fontes ou prepara um rascunho. O painel permite descarregar o prompt e o catálogo de pesquisa em simulação. A tarefa horária de pesquisa decorre no ChatGPT e compara as fontes da `main` em modo de simulação. O painel disponibiliza uma cópia dos ficheiros desta publicação e um HTML que também pode ler a versão atual do GitHub. As rondas do ChatGPT não escrevem no site nem nos logs da Vercel. Verifica as fontes em `/fontes`. O contador `pistas` dos logs de recolha indica novas referências guardadas, sem os títulos nem o conteúdo das fontes.

A primeira execução publica também as seis fichas iniciais que ainda conservem o conteúdo, a versão e a autoria da importação. Os restantes rascunhos ficam privados. A [integração](../src/server/recolha.ts) guarda as origens e agrupa referências à mesma entidade num intervalo de 30 dias. A regra pode juntar episódios diferentes ou perder notícias quando uma fonte deixa de as listar. Nesses casos, cria a ficha em falta manualmente. Os resumos seguem modelos e podem precisar de correção.

O painel mostra os dez últimos resultados e a base conserva trinta. Se uma fonte falhar, as restantes continuam. Quando todas falham, a rota guarda o relatório e devolve 503. Usa **Recolher agora** para repetir depois de resolver a falha. Uma retirada conserva o histórico e impede a reimportação da mesma origem.

### Arquivo e estatísticas

A primeira recolha inclui também o [arquivo histórico](../src/server/arquivo.ts). Se a base já tiver uma recolha, o servidor aplica a edição à cópia em memória para apresentar as mesmas fichas no portal e na área editorial. A leitura pública não grava no Blob. A próxima gravação editorial ou recolha confirma a edição com a verificação de versão habitual. A origem, a entidade e a data ajudam a identificar duplicados. Os identificadores das fichas históricas são estáveis e as retiradas e correções mantêm-se nas execuções seguintes.

O ficheiro [anual.csv](https://brechas-pt.vercel.app/dados/anual.csv) também está disponível em JSON. As referências contam endereços distintos sem o fragmento. As colunas de confirmação repartem as divulgações do ano em três grupos. As fichas por validar podem pertencer a qualquer desses grupos. A coluna `incidentes_por_ano_de_ocorrencia` usa o ano do incidente exclusivamente quando existe uma data exata.

### Visitas ao portal

O componente [Metricas.astro](../src/components/Metricas.astro) usa o Web Analytics da Vercel em produção. O painel **Analytics** do projeto mostra as visitas. O site não mede páginas com parâmetros, erros, a área editorial, os avisos confidenciais, a verificação de exposição nem as empresas guardadas. Não são enviados eventos personalizados. A função [metricas.js](../public/metricas.js) elimina os fragmentos antes da medição. O script e a recolha utilizam a própria origem, sem alargar a política de segurança do portal.

### Logs da aplicação

Abre os [logs em direto](https://vercel.com/brechas/brechas-pt/logs?timeline=pastHour&live=true) e seleciona **Production**. Para testar, abre o registo público e pesquisa uma entidade. Procura `brechas.pt` ou o nome do evento na caixa de pesquisa. O plano Hobby guarda uma hora de [Runtime Logs](https://vercel.com/docs/logs/runtime). Para recolhas anteriores, consulta o histórico no backoffice.

Cada pedido que chega ao middleware gera uma linha JSON com o método, a rota definida no Astro, o estado HTTP, o nível e a duração até à resposta em milissegundos. Para localizar um pedido em concreto, copia o valor de `X-Brechas-Pedido` dos cabeçalhos da resposta no separador Rede do navegador e pesquisa esse identificador nos logs. O identificador muda a cada pedido.

| Pesquisa | O que verificar |
| --- | --- |
| `registo`, `pesquisa`, `noticia`, `pagina` | Consultas ao portal. O registo e a pesquisa incluem o número de resultados. |
| `exportacao`, `rss`, `mcp` | Acesso aos canais de dados. As exportações incluem o nome validado do ficheiro e o total de linhas. |
| `admin.entrar`, `admin.sair`, `editorial` | Entradas, saídas e operações sobre notícias. Confirma o estado HTTP antes de considerar uma alteração concluída. |
| `aviso`, `admin.avisos` | Estado da entrega e gestão do canal confidencial. |
| `recolha.inicio`, `recolha` | Início e resultado da mesma execução. Filtra por `diaria` ou `manual`. Verifica as fontes em falha, os itens lidos, selecionados, repetidos e publicados. |
| `recolha.acesso` | Pedidos à rota agendada que não chegaram a iniciar a recolha. |
| [Erros da última hora](https://vercel.com/brechas/brechas-pt/logs?search=level%3Aerror&timeline=pastHour) | Consulta o estado HTTP e o campo `fase`. Se faltar o fim de uma recolha, pesquisa o identificador do início e verifica se a função atingiu o limite de tempo. |

O nível `warning` indica um pedido 4xx ou falha parcial de fontes, mesmo quando as restantes permitiram concluir a recolha. O nível `error` assinala uma resposta 5xx ou falha de todas as fontes. Se a gravação falhar, o evento não indica notícias publicadas. Os ficheiros estáticos servidos diretamente pela Vercel e as interações locais do navegador não passam por este middleware.

As mensagens da aplicação excluem parâmetros, texto pesquisado, identificadores das fichas, IP, cookies, credenciais, conteúdo dos avisos e mensagens de exceção. A Vercel recolhe separadamente metadados de acesso. Não partilhes os detalhes de pedidos privados. A instrumentação é automática nas funções da Vercel e pode ser testada localmente com `BRECHAS_LOGS=1 npm start` depois de compilar.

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
