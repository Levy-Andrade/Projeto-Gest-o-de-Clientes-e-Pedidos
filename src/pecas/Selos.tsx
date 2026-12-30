import { Ban, Check, CircleDollarSign, Clock3, PackageOpen, Truck, type LucideIcon } from 'lucide-react'
import type { SituacaoPagamento, StatusPedido } from '../servicos'

export const NOME_STATUS: Record<StatusPedido, string> = {
  Pendente: 'Pendente', Pago: 'Pago', Separacao: 'Em separação', Enviado: 'Enviado', Entregue: 'Entregue', Cancelado: 'Cancelado',
}
export const ICONE_STATUS: Record<StatusPedido, LucideIcon> = {
  Pendente: Clock3, Pago: CircleDollarSign, Separacao: PackageOpen, Enviado: Truck, Entregue: Check, Cancelado: Ban,
}
/** Nome do botão que leva o pedido ao próximo passo. */
export const ACAO_AVANCAR: Record<StatusPedido, string> = {
  Pendente: 'Confirmar pagamento', Pago: 'Separar pedido', Separacao: 'Marcar como enviado', Enviado: 'Marcar como entregue', Entregue: '', Cancelado: '',
}
const SITUACAO: Record<SituacaoPagamento, { texto: string; classe: string }> = {
  aguardando: { texto: 'Aguardando', classe: 'selo--alerta' },
  aprovado: { texto: 'Aprovado', classe: 'selo--roxo' },
  recusado: { texto: 'Não pago', classe: 'selo--neutro' },
  estornado: { texto: 'Devolvido', classe: 'selo--neutro' },
}

export function SeloStatus({ status }: { status: StatusPedido }) {
  const Icone = ICONE_STATUS[status]
  return <span className="selo" data-status={status}><Icone size={15} aria-hidden />{NOME_STATUS[status]}</span>
}
export function SeloPagamento({ situacao }: { situacao: SituacaoPagamento }) {
  const s = SITUACAO[situacao]
  return <span className={`selo ${s.classe}`}>{s.texto}</span>
}
