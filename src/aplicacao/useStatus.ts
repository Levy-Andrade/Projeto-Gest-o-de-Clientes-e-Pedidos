import { useState } from 'react'
import { proximoStatus } from '../../compartilhado/regras.js'
import { NOME_STATUS } from '../pecas/Selos'
import { servicos, type Pedido, type StatusPedido } from '../servicos'
import { useAvisos } from './avisos'
import { avisarMudanca, textoDoErro } from './useDados'

export function useStatus() {
  const avisar = useAvisos()
  const [ocupado, setOcupado] = useState<number | null>(null)
  const mudar = async (p: Pick<Pedido, 'id' | 'codigo'>, para: StatusPedido): Promise<boolean> => {
    setOcupado(p.id)
    try {
      await servicos.pedidos.mudarStatus(p.id, para)
      avisar({ texto: para === 'Cancelado' ? `${p.codigo} cancelado. Os itens voltaram ao estoque.` : `${p.codigo}: ${NOME_STATUS[para].toLowerCase()}.` })
      return true
    } catch (e) {
      avisar({ tipo: 'erro', texto: textoDoErro(e) })
      return false
    } finally {
      avisarMudanca()
      setOcupado(null)
    }
  }
  const avancar = (p: Pick<Pedido, 'id' | 'codigo' | 'status'>) => {
    const para = proximoStatus(p.status)
    return para ? mudar(p, para) : Promise.resolve(false)
  }
  return { mudar, avancar, ocupado }
}
