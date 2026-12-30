import { migrar } from '../banco/migrar.js'
import { comBanco } from './comum.js'

await comBanco(async (banco) => {
  const novas = await migrar(banco)
  console.log(novas.length > 0 ? `Migrações aplicadas: ${novas.join(', ')}` : 'O banco já está atualizado.')
})
