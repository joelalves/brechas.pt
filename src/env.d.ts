declare namespace App {
  interface Locals {
    log?: import('./server/logs.ts').LogPedido
    sessao?: import('./server/auth.ts').Sessao
    form?: URLSearchParams
    db?: import('./server/db.ts').Base
    emInvestigacao?: import('./data/registro.ts').Publicacao[]
    publicacoes?: import('./data/registro.ts').Publicacao[]
    marcas?: ReadonlyMap<string, string>
    demonstracao?: boolean
    semEdicao?: boolean
    dev?: boolean
  }
}
