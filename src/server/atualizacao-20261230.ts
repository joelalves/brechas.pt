import { validar, type Ficha } from '../data/registro.ts'
import type { Base } from './db.ts'

type Revisao = {
  id: string
  base: string
  estado: 'Publicada'
  motivo: string
  antes: Pick<Ficha, 'titulo' | 'dados' | 'fontes'>
  alteracoes: Partial<Pick<Ficha, 'dados' | 'factos' | 'impacto' | 'resposta' | 'fontes'>>
}
// Lote editorial pontual autorizado pelo operador em 30/12/2026.
// Não altera o modo de simulação do agente nem expõe um endpoint de escrita.
export const edicaoPontual = '2026-12-30T09:15:01.944Z'
export const revisoes: Revisao[] = [
  {
    "id": "cinel-2026-12-23",
    "base": "2026-12-29T17:12:29.505Z",
    "estado": "Publicada",
    "motivo": "Comunicado oficial de 23/12/2026: filiação, contenção e comunicação à PJ.",
    "antes": {
      "titulo": "CINEL confirmou a cópia de dados e documentos de formação",
      "dados": [
        "Nome",
        "Data de nascimento",
        "Morada",
        "Email",
        "Telefone",
        "Documento de identificação",
        "NIF",
        "NISS",
        "IBAN",
        "Histórico de formação"
      ],
      "fontes": [
        "https://w3.cinel.pt/incidente-de-seguranca/",
        "https://threat.pt/pt/ciberataques/cinel-2026-12"
      ]
    },
    "alteracoes": {
      "dados": [
        "Nome",
        "Data de nascimento",
        "Morada",
        "Email",
        "Telefone",
        "Documento de identificação",
        "NIF",
        "NISS",
        "IBAN",
        "Histórico de formação",
        "Filiação"
      ],
      "impacto": "Entre os elementos que podem constar dos processos estão documentos de identificação, dados bancários e filiação. As categorias variam em função da inscrição e dos documentos entregues.",
      "resposta": "Na atualização de 23 de dezembro de 2026, o CINEL informou que retirou de funcionamento o servidor afetado, iniciou a migração da plataforma de formação para uma nova infraestrutura e comunicou formalmente o incidente à Polícia Judiciária. Também informou o CERT.PT e iniciou notificações diretas aos titulares potencialmente afetados."
    }
  },
  {
    "id": "vorwerk-portugal-2026-12-17",
    "base": "2026-12-29T17:12:43.886Z",
    "estado": "Publicada",
    "motivo": "Comunicado oficial da Vorwerk atualizado em 23/12/2026: delimitação, divulgação dos dados e autoridades notificadas.",
    "antes": {
      "titulo": "Dados de clientes e agentes das marcas Bimby e Kobold foram expostos",
      "dados": [
        "Morada",
        "NIF",
        "Telefone",
        "Email"
      ],
      "fontes": [
        "https://rr.pt/noticia/pais/2026/12/17/lamentamos-profundamente-ciberataque-a-bimby-rouba-milhoes-de-dados-de-clientes/497989/",
        "https://executivedigest.sapo.pt/bimby-confirma-ciberataque-em-portugal-pede-desculpa-aos-clientes-e-alerta-para-possiveis-tentativas-de-fraude/"
      ]
    },
    "alteracoes": {
      "dados": [
        "Morada",
        "NIF",
        "Telefone",
        "Email",
        "Nome"
      ],
      "factos": "A Vorwerk Portugal comunicou um ataque a um sistema local e a exposição de dados de clientes e agentes comerciais. Em 23 de dezembro de 2026, a empresa esclareceu num comunicado que houve acesso e cópia ilícitos de dados de uma aplicação informática local em Portugal e confirmou a publicação de informação proveniente desse sistema.",
      "impacto": "Podem estar em causa nomes, moradas, NIF e contactos. A contagem de registos divulgada pela imprensa não permite saber quantas pessoas distintas foram afetadas. A Vorwerk indica que não encontrou indícios de comprometimento de outros sistemas, incluindo Cookidoo, MyKobold e os equipamentos Bimby e Kobold.",
      "resposta": "Segundo a atualização de 23 de dezembro, a empresa desativou preventivamente a aplicação local, notificou a CNPD e apresentou queixa-crime à Polícia Judiciária. A investigação continua. A redefinição preventiva das palavras-passe do Cookidoo foi uma medida de proteção, sem indicação de comprometimento dessa aplicação.",
      "fontes": [
        "https://rr.pt/noticia/pais/2026/12/17/lamentamos-profundamente-ciberataque-a-bimby-rouba-milhoes-de-dados-de-clientes/497989/",
        "https://executivedigest.sapo.pt/bimby-confirma-ciberataque-em-portugal-pede-desculpa-aos-clientes-e-alerta-para-possiveis-tentativas-de-fraude/",
        "https://www.vorwerk.com/pt/pt/c/home/landingpages/informacoes-importantes-sobre-um-incidente-de-seguranca"
      ]
    }
  }
]
type Linha = {
  id: string; estado: string; versao: number; trabalho: string;
  visivel: string | null; publicada: string | null; atualizada: string
}

// Apenas é executado dentro da transação do arquivo. O lote identifica a versão
// pública lida; qualquer alteração humana posterior ou rascunho impede a escrita.
export function aplicarRevisoes(db: Base, instante: string) {
  if (instante !== edicaoPontual) return 0
  db.exec(`CREATE TABLE IF NOT EXISTS revisoes_automaticas (
    ficha TEXT NOT NULL REFERENCES fichas(id), versao INTEGER NOT NULL,
    anterior TEXT NOT NULL CHECK(json_valid(anterior)),
    publicada TEXT NOT NULL, atualizada TEXT NOT NULL,
    estado TEXT NOT NULL, PRIMARY KEY(ficha,versao)
  ) STRICT`)
  let total = 0
  for (const revisao of revisoes) {
    const r = db.prepare('SELECT * FROM fichas WHERE id=?').get(revisao.id) as unknown as Linha | undefined
    if (!r?.visivel || !r.publicada || r.estado !== revisao.estado || r.atualizada !== revisao.base) continue
    const anterior = JSON.parse(r.visivel)
    const { automatica: _automatica, ...visivel } = anterior
    const trabalho = JSON.parse(r.trabalho) as Ficha
    if (JSON.stringify(visivel) !== JSON.stringify(trabalho)) continue
    if (Object.entries(revisao.antes).some(([k,v]) => JSON.stringify(trabalho[k as keyof Ficha]) !== JSON.stringify(v))) continue
    const nova: Ficha = { ...trabalho, ...revisao.alteracoes, entidade: trabalho.entidade, data: trabalho.data }
    if (!trabalho.fontes.every((fonte) => nova.fontes.includes(fonte))) continue
    if (JSON.stringify(nova) === JSON.stringify(trabalho)) continue
    validar(nova)
    db.prepare(`INSERT INTO revisoes_automaticas(ficha,versao,anterior,publicada,atualizada,estado)
      VALUES(?,?,?,?,?,?)`).run(r.id, r.versao, r.visivel, r.publicada, r.atualizada, r.estado)
    db.prepare(`UPDATE fichas SET estado='Por validar', versao=versao+1, trabalho=?, visivel=?, atualizada=?
      WHERE id=? AND versao=?`).run(JSON.stringify(nova), JSON.stringify({...nova, automatica:true}), instante, r.id, r.versao)
    db.prepare(`INSERT INTO historico(ficha,versao,autor,instante,acao,motivo) VALUES(?,?,?,?,?,?)`)
      .run(r.id, r.versao+1, 'agente editorial', instante, 'Atualização automática', revisao.motivo)
    total++
  }
  return total
}
