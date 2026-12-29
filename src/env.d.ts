declare namespace App {
  interface Locals {
    sessao?: import('./server/auth.ts').Sessao
    form?: URLSearchParams
    db?: import('./server/db.ts').Base
    publicacoes?: import('./data/registro.ts').Publicacao[]
    demonstracao?: boolean
    semEdicao?: boolean
  }
}
