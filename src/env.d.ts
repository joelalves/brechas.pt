declare namespace App {
  interface Locals {
    sessao?: import('./server/auth.ts').Sessao
    form?: URLSearchParams
  }
}
