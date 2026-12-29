# Brechas.pt · Casos de uso

O registo serve quem quer perceber um incidente em Portugal e decidir como agir. A equipa revê as notícias automáticas depois da publicação e aprova os rascunhos manuais antes da primeira publicação. Empresas e organismos públicos podem ser abrangidos. Uma indisponibilidade, por si só, não prova uma fuga de dados.

## Consulta pública

| ID | Como leitor, quero… | Critério de aceitação |
| --- | --- | --- |
| UC01 | Encontrar uma entidade ou notícia | A pesquisa ignora maiúsculas e acentos. Posso combinar ano, setor, risco e tipo de dados, limpar filtros e abrir uma ligação permanente. |
| UC02 | Perceber o que aconteceu | A ficha distingue data de divulgação, factos, impacto, tipo de dados, aspetos por confirmar e fontes públicas. O risco é uma avaliação editorial. |
| UC03 | Saber o que a organização poderia ter feito | Cada ficha tem medidas concretas de prevenção e mitigação para a entidade. As medidas são hipóteses prudentes, sem imputar falhas não documentadas. |
| UC04 | Proteger-me | A ficha separa prevenção pessoal de ações imediatas. Explica os limites do que o utilizador pode evitar. |
| UC05 | Verificar se os meus dados foram expostos | A ficha dá acesso ao canal verificado da entidade, quando disponível, e à pesquisa de email do Have I Been Pwned. A consulta é feita no destino. Não recolhemos email, NIF, palavras-passe de terceiros ou ficheiros de fugas. Um resultado negativo não exclui exposição. |
| UC06 | Conhecer os critérios | Posso consultar o âmbito, como se validam as fontes, a escala de risco e os limites da cobertura. |

## Administração

| ID | Como responsável editorial, quero… | Critério de aceitação |
| --- | --- | --- |
| UC07 | Entrar e sair em segurança | Uma conta local criada pelo operador permite iniciar uma sessão limitada no tempo. Não há credenciais por omissão nem registo público. |
| UC08 | Preparar notícias | Posso criar, guardar e editar rascunhos, indicar fontes e um canal oficial e preencher em separado as recomendações para empresas e para pessoas. |
| UC09 | Validar uma notícia | Posso pré-visualizar e submeter a ficha para revisão. A aprovação exige fontes HTTPS, campos obrigatórios e confirmação explícita da revisão. Uma rejeição exige motivo e pode ser corrigida. |
| UC10 | Controlar a publicação | Posso publicar uma notícia manual aprovada, validar uma ficha automática ou corrigir e publicar a nova versão. Guardar um rascunho preserva a versão pública. Retirar a publicação exige motivo. |
| UC11 | Acompanhar o trabalho | O painel permite procurar e filtrar estados. O histórico regista autor, data, decisão e motivo interno. Alterações simultâneas não se sobrepõem em silêncio. |
| UC12 | Recolher notícias automaticamente | O processo corre diariamente em produção. Uma falha numa fonte não bloqueia as outras. O painel permite antecipar a recolha e consultar os resultados. |
| UC13 | Publicar por omissão | Uma ficha elegível aparece logo no registo, com a fonte e o aviso «Por validar». A indicação desaparece após confirmação editorial. |
| UC14 | Preservar as decisões | Repetir a recolha não duplica fontes já vistas, não repõe uma notícia retirada e não substitui uma correção humana. |

## Fluxo editorial

Uma notícia automática entra em **Por validar** e fica imediatamente visível. O editor pode confirmar, editar ou retirar a publicação. O grau de confirmação da exposição é independente da validação editorial.

As notícias criadas manualmente seguem este fluxo.

Rascunho → Em revisão → Aprovada → Publicada. Uma rejeição devolve o trabalho ao editor. Guardar alterações invalida a aprovação. O estado editorial é independente da certeza sobre o impacto. Uma única pessoa pode gerir a primeira versão, com ações distintas para validar e publicar.

## Fora da primeira versão

Notificações, receção de denúncias confidenciais, estatísticas da CNPD e API de pesquisa de emails. Qualquer integração futura precisa de uma análise específica de privacidade. Nunca importar dados pessoais provenientes de fugas.
