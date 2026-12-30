import { migrar } from '../banco/migrar.js'
import { catalogo } from '../catalogo.js'
import { CONTAS_DEMONSTRACAO, semearExemplos } from '../exemplos.js'
import { comBanco } from './comum.js'

await comBanco(async (banco) => {
  await migrar(banco)
  if (await semearExemplos(banco, catalogo, new Date())) {
    console.log('Dados de exemplo gravados na empresa Núcleo.')
    console.log(`Atenção: ${CONTAS_DEMONSTRACAO.painel[0].email} e ${CONTAS_DEMONSTRACAO.loja} têm senha pública. Não use este banco com dados reais.`)
  } else {
    console.log('A empresa Núcleo já tem dados. Nada foi alterado.')
  }
})
