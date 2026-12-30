import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Lista } from '../servicos'
import { formatarNumero } from '../uteis/formato'

export function Paginacao({ lista, irPara }: { lista: Lista<unknown>; irPara: (pagina: number) => void }) {
  if (lista.total === 0) return null
  const de = (lista.pagina - 1) * lista.porPagina + 1
  const ate = Math.min(lista.total, lista.pagina * lista.porPagina)
  return (
    <nav className="paginacao" aria-label="Páginas">
      <span className="texto-2" aria-live="polite">{formatarNumero(de)} a {formatarNumero(ate)} de {formatarNumero(lista.total)}</span>
      {lista.paginas > 1 && (
        <span className="linha">
          <button type="button" className="botao-icone" aria-label="Página anterior" disabled={lista.pagina <= 1} onClick={() => irPara(lista.pagina - 1)}><ChevronLeft size={20} aria-hidden /></button>
          <span>{lista.pagina} de {lista.paginas}</span>
          <button type="button" className="botao-icone" aria-label="Próxima página" disabled={lista.pagina >= lista.paginas} onClick={() => irPara(lista.pagina + 1)}><ChevronRight size={20} aria-hidden /></button>
        </span>
      )}
    </nav>
  )
}
