# Desenvolvimento e operação do brechas.pt

## Comparar a versão de desenvolvimento

A 2 de janeiro de 2027, a branch `dev` recebeu os [quatro commits da main](https://github.com/joelalves/brechas.pt/compare/bf5a8ef...085b2dc) e integrou o histórico de [midudev/brechas.es até 715626c](https://github.com/midudev/brechas.es/compare/737a4b7...715626c). A comparação [main → dev](https://github.com/joelalves/brechas.pt/compare/main...dev) mostra a adaptação portuguesa. O [guia de DEV](docs/VERCEL.md#replica-dev) explica o isolamento da base e como obter uma nova cópia.

| Área | O que comparar com a produção |
| --- | --- |
| Pesquisa | Procurar [uma entidade pelo identificador](https://brechas-pt-git-dev-brechas.vercel.app/?q=dominios-pt#registo). A correspondência exata tem prioridade na ordem automática, antes da paginação e do limite do MCP público. Uma ordenação manual prevalece. |
| Entidades | Em [Empresas de 2026](https://brechas-pt-git-dev-brechas.vercel.app/empresas/2026#registo), o número de casos e a última divulgação referem-se ao período selecionado. |
| Telemóvel | Em [Filtros](https://brechas-pt-git-dev-brechas.vercel.app/#registo), escolher um ano e cancelar. Repetir e aplicar. Só a confirmação muda a lista. A pesquisa continua disponível com JavaScript desativado. |
| Fichas | Na [secção de direitos](https://brechas-pt-git-dev-brechas.vercel.app/brecha/municipio-de-lisboa-2021-07-01#direitos) consultar o modelo de acesso, os prazos e os contactos da CNPD. |
| Privacidade | Uma falha ao guardar ou remover uma entidade conserva a seleção anterior. A comunicação confidencial preserva o texto em caso de falha ou edição durante o envio. Este canal continua inativo no Preview. |
| Descoberta | O mapa inclui temas com resultados em cada vista. As listas mantêm os metadados durante a pesquisa. O RSS português já ordenava as entradas pela data de publicação. |
| Identidade visual | [47 logótipos e respetivas origens](docs/logotipos.md). A integração não importa casos espanhóis. |

O original tem 40 novos commits desde `737a4b7`. A edição portuguesa mantém o rodapé local e os canais portugueses. O relatório anual espanhol sobre a Yotpo, os idiomas castelhano e catalão e as alterações a Cloudflare D1, KV, Turnstile e Bun são específicos do original. O portal português usa Node, SQLite e Blob. O fluxo de testes continua a verificar a `main` e os pedidos de integração, com permissões de leitura e instalação sem scripts nem cache partilhada. O agente editorial, o agendamento e o MCP de receção do Grok mantêm o comportamento da `main`.

### Edição das fichas

No backoffice, em **Acontecimentos com fonte**, introduz até 20 linhas no formato `AAAA-MM-DD | https://… | Acontecimento documentado.` Usa uma das ligações da ficha e uma descrição de até 160 caracteres. O portal inclui automaticamente as datas públicas do caso e das decisões. As notas internas e as revisões editoriais ficam fora da cronologia.

Em **Excertos a negrito**, indica até 12 excertos literais dos factos, impacto ou resposta, um por linha, com até 160 caracteres cada. Sem seleção manual, o portal pode realçar a primeira frase completa dos factos. Estes campos são opcionais e não exigem migração da base nem alterações à API pública. A réplica de DEV aceita o formato anterior e o atual.

## Ambiente

Para alojamento na Vercel, segue o [guia de publicação](docs/VERCEL.md). As instruções de servidor e disco persistente abaixo destinam-se a instalações locais ou com servidor próprio.

Usa Node.js 24 atualizado (24.16 ou posterior na série 24) e npm. Corre os comandos a partir da raiz do projeto.

| Comando | Resultado |
| --- | --- |
| `npm ci` | Instala as versões fixadas no ficheiro de dependências. |
| `npm run demo` | Compila e cria uma demonstração local temporária, com seis fichas e conta aleatória para `editor`. |
| `npm run conta -- joana` | Cria a conta local e pede uma frase-passe entre 15 e 256 caracteres, sem a mostrar. |
| `npm run conta -- joana --alterar` | Altera a frase-passe e termina as sessões da conta. |
| `npm run importar` | Importa a amostra para rascunhos. Ignora pares de entidade e data já presentes no trabalho editorial. |
| `npm run dev` | Inicia o servidor de desenvolvimento local do Astro. |
| `npm run check` | Verifica os tipos e os componentes Astro. |
| `npm test` | Compila a aplicação e corre testes de regras editoriais, pesquisa, autenticação e HTTP. |
| `npm run build:vercel` | Gera a função e os recursos estáticos da Vercel. |
| `npm run test:vercel` | Compila a função da Vercel e testa-a com o armazenamento simulado. |
| `npm run build` | Gera a aplicação de servidor em `dist/`. |
| `npm start` | Inicia a versão compilada. |

A criação de conta aceita também a frase-passe pela entrada padrão. Nunca a passes como argumento nem a guardes no repositório. Para distinguir decisões no histórico, atribui uma conta a cada membro da equipa. Todas as contas têm permissões editoriais completas.

## Configuração

| Variável de ambiente | Valor por omissão | Utilização |
| --- | --- | --- |
| `BRECHAS_DB` | `var/brechas.sqlite` | Caminho para a base SQLite. Usa o mesmo valor no servidor e nos comandos de gestão. |
| `BRECHAS_ORIGIN` | Vazia | Origem HTTPS canónica, sem caminho nem barra final. Define-a na compilação e no arranque em produção. |
| `HOST` | `127.0.0.1` | Endereço de escuta do servidor. |
| `PORT` | `4321` | Porta do servidor e da demonstração. |

Corre `npm test` e `npm run demo` com a variável `BRECHAS_ORIGIN` vazia. Cada um recompila a pasta `dist/`. Faz a compilação para produção depois dos testes e numa pasta de trabalho própria.

## Exemplo de instalação com proxy HTTPS

Prepara uma máquina com disco persistente e uma conta de serviço sem privilégios. Cria o diretório de dados fora da raiz pública e dá acesso apenas à conta de serviço. Substitui o domínio de exemplo pelo domínio que controlas.

```sh
umask 077
export BRECHAS_DB=/srv/brechas/dados/registo.sqlite
export BRECHAS_ORIGIN=https://registo.example.org
export HOST=127.0.0.1
export PORT=4321
npm ci
npm run build
npm run conta -- editor
npm start
```

O comando de criação da conta só é necessário na primeira instalação. Um serviço de produção deve manter as mesmas variáveis entre arranques.

- Termina TLS no proxy. Restringe a ligação ao processo Node ao proxy. Encaminha `Host` e `X-Forwarded-Host` com o domínio canónico, `X-Forwarded-Proto` com `https` e `X-Forwarded-Port` com a porta externa. Substitui valores recebidos do cliente e rejeita domínios desconhecidos.
- Não publiques a raiz do projeto, a base, os registos de pedidos ou o servidor de desenvolvimento. Evita guardar parâmetros de pesquisa, cookies, cabeçalhos privados e corpos de formulários nos registos de acesso.
- Protege `/admin` com limitação de pedidos no proxy e, se possível, um segundo fator de autenticação no acesso à rede ou no proxy de identidade. Respeita a política de cache da aplicação.
- O servidor de aplicação limita as tentativas por conta e endereço observado. Um proxy pode fazer com que vários utilizadores partilhem o mesmo endereço.
- Confirma o início e o fim de sessão, a publicação, a retirada e o restauro de uma cópia antes da abertura ao público. A publicação no GitHub não configura DNS, alojamento ou certificados.

## Dados e cópias de segurança

A aplicação corre numa instância com SQLite em modo WAL. Os ficheiros auxiliares podem conter alterações recentes. Usa uma cópia consistente através da ferramenta SQLite e guarda-a numa localização privada com acesso limitado.

```sh
umask 077
sqlite3 "$BRECHAS_DB" ".backup '/srv/brechas/copia.sqlite'"
sqlite3 /srv/brechas/copia.sqlite 'PRAGMA integrity_check'
```

Para restaurar, para o serviço, preserva a base atual e os seus ficheiros auxiliares, restaura para um caminho novo e verifica a integridade. Elimina as sessões recuperadas com `DELETE FROM sessoes` na cópia restaurada antes de voltar a iniciar o serviço. Testa o restauro regularmente. A base inclui dados de autenticação e notas internas.

## Arquitetura e regras

- `src/pages` e `src/components` contêm páginas Astro renderizadas no servidor. Os formulários usam GET para pesquisa e POST para alterações. Os visitantes só consultam publicações.
- `src/data/registro.ts` lê e valida os campos, filtra e ordena notícias. As ligações têm de usar HTTPS. O editor verifica manualmente a relevância das fontes e a titularidade dos destinos. A aplicação não transfere o conteúdo dos endereços indicados.
- `src/server/editorial.ts` mantém a ficha de trabalho separada da última versão pública. Cada alteração corre numa transação com controlo de versão e gera um evento com autor e data. O histórico regista decisões e motivos internos. Não há arquivo integral de textos anteriores.
- `src/server/auth.ts` usa scrypt, sessões aleatórias com duração máxima de oito horas e revogação. `src/middleware.ts` verifica a origem dos formulários, a sessão e o token CSRF nas alterações autenticadas. O cookie é HttpOnly, SameSite Strict e Secure em HTTPS.
- `scripts/amostra.ts` contém as seis notícias de exemplo e as respetivas fontes. A recolha pode publicar estas fichas enquanto estiverem intactas.
- `src/server/observacao.ts` lê os canais ativos e `src/server/provas.ts` cruza as provas. `src/server/recolha.ts` integra-as com deteção de duplicados e registo de resultados. A [recolha horária](docs/VERCEL.md#recolha-horária) é autenticada por um segredo exclusivo de produção.
- `e2e/` usa a infraestrutura de testes do Node.js. Os testes usam bases em memória ou ficheiros temporários, com credenciais aleatórias. Não consultam serviços externos.

O projeto não aloja dados de fugas, não recebe denúncias confidenciais e não envia emails. A verificação de exposição é externa e não requer uma chave de API.

## Leituras públicas e pesquisa

- As exportações validam o nome antes de abrir o registo. Os indicadores fixos em JSON e CSV e as mensagens de configuração do MCP dispensam a base. As pesquisas válidas de um lote MCP partilham a mesma leitura.
- Na Vercel, a cache em memória de cada instância contém apenas fichas públicas. A chave distingue ambiente, armazenamento, ficheiro e credencial. Os pedidos recebidos antes do envio do GET partilham a leitura. Os que chegam depois aguardam outra verificação do ETag, inclusive após alterações noutra instância. Não há prazo adicional de reutilização. Uma escrita local invalida a versão e uma falha de leitura devolve 503.
- A página completa e `GET /api/pesquisa` usam `Resultados.astro`. O segundo devolve HTML parcial sem cache para atualizar `#vistas` e `#resultados`. O formulário GET continua a funcionar sem JavaScript e serve de alternativa se o pedido parcial falhar. O endereço partilhável continua a ser o da página completa.
- Para testar localmente, usar `npm run check`, `npm test` e `npm run test:vercel` em sequência. O último comando usa um Blob em memória e simula leituras simultâneas, falhas e retiradas. No navegador, verificar a pesquisa com e sem JavaScript, o foco do teclado e a substituição rápida de uma pesquisa por outra. Num ecrã estreito, testar também a passagem de várias fichas para uma com latência elevada.

## Desempenho do painel e da recolha

O painel de administração aceita `q`, `estado` e `pagina`. Aplica os filtros antes de mostrar 25 fichas por página. Os totais ao lado de cada estado abrangem o arquivo inteiro. O agente, as exportações e a pesquisa pública mantêm os limites próprios. O diretório mostra até 50 organizações por página e mantém juntas todas as notícias da mesma entidade.

A integração lê o índice de origens uma vez por transação e grava cada associação nova apenas uma vez. Uma edição ou retirada preserva as referências anteriores. Numa repetição por conflito de escrita, a nova transação reconstrói o índice a partir da versão atual da base.

Quando existe uma operação de armazenamento medida, a linha final do pedido inclui `blob`.

| Campo | Como interpretar |
| --- | --- |
| `tamanho_bytes` | Tamanho da última versão observada, incluindo uma versão reutilizada. |
| `get_200`, `bytes_lidos` | Descargas completas e bytes de conteúdo lidos. |
| `cache_304` | Revalidações da projeção pública sem nova descarga. |
| `escrita_304` | Validações antes da gravação, separadas dos acertos da cache pública. |
| `partilhadas` | Pedidos que aproveitaram a leitura iniciada por outro pedido. Só o primeiro contabiliza o GET. |
| `gravacoes`, `bytes_escritos` | Gravações confirmadas e bytes do conteúdo confirmado. |

Os contadores medem operações lógicas da aplicação e excluem cabeçalhos e tráfego interno do SDK. Para estimar a proporção de revalidações públicas que evitaram a descarga, considerar apenas pedidos de leitura pública que consultaram o Blob e dividir a soma de `cache_304` pela soma de `get_200` e `cache_304`. Excluir pedidos de edição e recolha. O bloco contém apenas números.

Consultar o [ensaio local da fase 2](docs/DESEMPENHO-FASE-2.md) para os cenários, limites e testes de regressão.

O [balanço das fases 2 e 3](docs/DESEMPENHO-FASES-2-3.md) inclui os ensaios de concorrência, o arquivo reversível de pistas, os recursos do navegador e um roteiro para testar em Preview. No bloco `blob`, `ocupacao_pct` mede a ocupação em relação a `limite_bytes`. O campo opcional `alerta` indica o limiar atingido. Se a operação for recusada por tamanho, consultar também `recusado_bytes`.

O build gera os WebP a partir dos PNG locais indicados em `src/data/logotipos.ts`. Para acrescentar um logótipo, guardar o original em `public/logos`, atualizar o mapa e executar `npm test`. O serviço de imagem em tempo de execução está em modo de passagem direta. Se forem necessárias transformações de imagens dinâmicas no futuro, rever esta configuração.
