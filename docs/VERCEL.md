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

Sem armazenamento ligado, o site mostra uma demonstração identificada com seis exemplos, pesquisa, filtros, fichas e ligações de apoio. Nesta fase a edição está fechada e as páginas pedem aos motores de pesquisa que não as indexem. As pré-visualizações de outros ramos também usam este modo.

## 2. Ativar o registo e a área editorial

1. No projeto, abre **Storage → Create Database → Blob**. Cria um armazenamento **Private** dedicado ao brechas.pt. Escolhe uma região europeia disponível e liga o armazenamento ao projeto apenas em **Production**. Mantém os nomes de variáveis propostos pela Vercel.
2. Em **Settings → Environment Variables**, cria `BRECHAS_ADMIN_PASSWORD` só em **Production** e marca-a como sensível. Gera uma frase-passe exclusiva de 15 a 256 caracteres no teu gestor de palavras-passe. Guarda-a aí. Não a coloques no GitHub, em capturas de ecrã nem em mensagens.
3. Em **Deployments**, abre o menu da última versão de `main` e escolhe **Redeploy**. As alterações às variáveis aplicam-se ao novo deployment.
4. Abre o domínio principal de produção, acrescenta `/admin` e entra com o utilizador `editor`. Os seis exemplos aparecem como rascunhos. Revê os factos e fontes, envia para revisão, confirma, aprova e publica apenas as notícias que validaste.
5. Numa janela privada, verifica se a notícia ficou visível. Testa uma correção guardada como rascunho e confirma que a versão pública se mantém. Uma retirada deve fazer a ficha deixar de estar disponível.

A ligação ao Blob disponibiliza `BLOB_STORE_ID` com autenticação OIDC ou, em ligações mais antigas, `BLOB_READ_WRITE_TOKEN`. O código usa o SDK da Vercel no servidor. Nunca publiques o ficheiro SQLite ou as variáveis secretas. Um armazenamento público não serve para este projeto.

## 3. Domínio e resolução de problemas

| Situação | Como proceder |
| --- | --- |
| A página continua em demonstração | Abre o domínio de produção. Confirma a ligação do Blob a Production e volta a publicar depois de ligar o armazenamento. |
| O registo está vazio | A base privada contém apenas rascunhos até à primeira publicação. |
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

## Verificar antes de publicar

```sh
npm ci
npm run check
npm test
npm run test:vercel
```

O último comando executa a função empacotada pelo adaptador com armazenamento simulado. Verifica a separação de ambientes, o primeiro acesso, a publicação, os conflitos e a retirada. A verificação do domínio e do armazenamento real faz-se no projeto de produção.

Referências oficiais — [Astro na Vercel](https://docs.astro.build/en/guides/integrations-guide/vercel/), [Blob privado](https://vercel.com/docs/vercel-blob/private-storage), [variáveis de ambiente](https://vercel.com/docs/environment-variables) e [leituras e escritas condicionais](https://vercel.com/docs/vercel-blob/using-blob-sdk).
