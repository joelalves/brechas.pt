# Desenvolvimento e operação do brechas.pt

## Comparar a versão de desenvolvimento

A branch `dev` integra as alterações do projeto original até [9068234](https://github.com/midudev/brechas.es/commit/9068234fed86dc74cfd141ec2137fc7d8ba80ba0). O [guia de DEV](docs/VERCEL.md#replica-dev) explica o isolamento da base e como obter uma nova cópia.

| Área | O que comparar com a produção |
| --- | --- |
| Registo | Os seis filtros em **Dados** e os atalhos com ícones em **Explorar o registo**. Os totais mostram as notícias do registo, sem alegações em investigação. |
| Notícias | Ligações aos novos guias para nome de utilizador, mensagens privadas, dados económicos, denúncias ou sanções, IP ou localização e assinatura. Os termos originais das fontes mantêm-se nas exportações. |
| Rodapé | Ligações à Guatemala, ao Panamá e ao projeto de origem em Espanha. |
| Identidade visual | Sete logótipos adicionais, sem importar incidentes espanhóis. |
| Recolha | Verifica frases de exposição e exclusão em `e2e/desenvolvimento.test.ts`. O adaptador para Portugal mantém o armazenamento em SQLite e Blob. A alteração do índice de Cloudflare do projeto espanhol aplica-se apenas à arquitetura original. |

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
- `src/server/fontes.ts` seleciona notícias de canais fixos. `src/server/recolha.ts` integra-as com deteção de duplicados e registo de resultados. A [recolha diária](docs/VERCEL.md#recolha-diária) é autenticada por um segredo exclusivo de produção.
- `e2e/` usa a infraestrutura de testes do Node.js. Os testes usam bases em memória ou ficheiros temporários, com credenciais aleatórias. Não consultam serviços externos.

O projeto não aloja dados de fugas, não recebe denúncias confidenciais e não envia emails. A verificação de exposição é externa e não requer uma chave de API.
