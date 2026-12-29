// O armazenamento de DEV só é selecionado para a branch e a edição previstas.
// Falha em segurança se aparecerem credenciais de produção por engano no Preview.
export const emDev = (env: NodeJS.ProcessEnv) =>
  env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'dev'

export function armazenamentoDev(env: NodeJS.ProcessEnv) {
  const edicao = env.BRECHAS_DEV_EDICAO
  const storeId = env.BRECHAS_DEV_BLOB_STORE_ID
  if (
    !emDev(env) ||
    !edicao ||
    !/^[a-z0-9][a-z0-9-]{0,47}$/.test(edicao) ||
    !storeId ||
    !/^store_[a-zA-Z0-9]+$/.test(storeId) ||
    env.BLOB_READ_WRITE_TOKEN ||
    env.BLOB_STORE_ID ||
    env.BRECHAS_ADMIN_PASSWORD ||
    env.CRON_SECRET
  )
    return null
  return { storeId, ficheiro: 'brechas-pt-dev/' + edicao + '.sqlite' }
}

export function dominioDev(env: NodeJS.ProcessEnv) {
  const host = env.VERCEL_BRANCH_URL || env.VERCEL_URL
  return emDev(env) && host && /^[a-z0-9-]+\.vercel\.app$/.test(host) ? 'https://' + host : ''
}
