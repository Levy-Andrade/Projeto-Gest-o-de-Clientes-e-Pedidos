import { boletoDemonstracao, paraReais, pixDemonstracao } from '../../compartilhado/regras.js'
import type { ProvedorLocal } from './provedor.js'

/** Padrão: nenhuma cobrança existe. O resultado é escolhido em "simular pagamento". */
export const demonstracao: ProvedorLocal = {
  nome: 'demonstracao',
  tipo: 'local',
  gerar: ({ codigo, forma, totalCentavos }) => ({
    pixCopiaECola: forma === 'pix' ? pixDemonstracao(codigo, paraReais(totalCentavos)) : null,
    boletoLinha: forma === 'boleto' ? boletoDemonstracao(paraReais(totalCentavos)) : null,
  }),
}
