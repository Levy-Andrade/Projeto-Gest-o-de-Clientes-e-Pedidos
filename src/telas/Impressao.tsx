import { createPortal } from 'react-dom'
import { CodigoBarras } from '../pecas/CodigoBarras'
import type { Pedido } from '../servicos'
import { formatarDataHora } from '../uteis/formato'
import { linhasDoEndereco } from './PedidoAberto'

/** Etiqueta: colada no pacote. Romaneio: lista de conferência de quem separa. O CSS de impressão mostra só o escolhido. */
export function imprimir(qual: 'etiqueta' | 'romaneio') {
  document.body.dataset.imprimir = qual
  const limpar = () => { delete document.body.dataset.imprimir; window.removeEventListener('afterprint', limpar) }
  window.addEventListener('afterprint', limpar)
  window.print()
}

export function Impressao({ pedido: p, empresa }: { pedido: Pedido; empresa: string }) {
  const unidades = p.itens.reduce((s, i) => s + i.quantidade, 0)
  return createPortal(
    <div className="papel" aria-hidden>
      <div className="papel__etiqueta">
        <p><b>{empresa}</b><span>{unidades} un.</span></p>
        <CodigoBarras texto={p.codigo} altura={70} />
        <p className="papel__codigo">{p.codigo}</p>
        <hr />
        <p>Para</p>
        <p className="papel__nome">{p.cliente.nome}</p>
        {linhasDoEndereco(p.endereco).map((l) => <p key={l}>{l}</p>)}
      </div>
      <div className="papel__romaneio">
        <header><div><p className="papel__nome">Romaneio {p.codigo}</p><p>{empresa}, {formatarDataHora(p.criadoEm)}</p><p>Cliente: {p.cliente.nome}</p></div><CodigoBarras texto={p.codigo} altura={56} /></header>
        <table>
          <thead><tr><th>Conferido</th><th>SKU</th><th>Produto</th><th>Opção</th><th>Quantidade</th></tr></thead>
          <tbody>{p.itens.map((i) => <tr key={i.sku}><td><i /></td><td>{i.sku}</td><td>{i.nome}</td><td>{i.cor}, {i.tamanho}</td><td>{i.quantidade}</td></tr>)}</tbody>
        </table>
        <p>Total de unidades: {unidades}</p>
        {p.observacoes && <p>Observações: {p.observacoes}</p>}
        <p className="papel__assina">Separado por ______________________________ em ____/____/______</p>
      </div>
    </div>, document.body)
}
