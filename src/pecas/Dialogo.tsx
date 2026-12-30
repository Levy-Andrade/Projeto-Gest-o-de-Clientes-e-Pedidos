import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Usa o <dialog> do navegador: prende o foco, fecha com Esc e devolve o foco a quem abriu. */
export function Dialogo({ titulo, aoFechar, largo, children }: { titulo: string; aoFechar: () => void; largo?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    const antes = document.activeElement
    d?.showModal()
    return () => {
      d?.close()
      if (antes instanceof HTMLElement && antes.isConnected) antes.focus()
    }
  }, [])
  // Fora da árvore da página: um diálogo com formulário pode ser aberto de dentro de outro formulário.
  return createPortal(
    <dialog
      ref={ref}
      className={`dialogo${largo ? ' dialogo--largo' : ''}`}
      aria-labelledby={id}
      onSubmit={(e) => e.stopPropagation()}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); aoFechar() } }}
    >
      <div className="dialogo__topo">
        <h2 id={id}>{titulo}</h2>
        <button type="button" className="botao-icone" aria-label="Fechar" onClick={aoFechar}><X size={20} aria-hidden /></button>
      </div>
      <div className="dialogo__corpo">{children}</div>
    </dialog>,
    document.body,
  )
}

export function Confirmar({ titulo, children, confirmar, perigo, ocupado, aoConfirmar, aoFechar }: {
  titulo: string; children: ReactNode; confirmar: string; perigo?: boolean; ocupado?: boolean; aoConfirmar: () => void; aoFechar: () => void
}) {
  return (
    <Dialogo titulo={titulo} aoFechar={aoFechar}>
      <div className="pilha pilha--curta texto-2">{children}</div>
      <div className="dialogo__acoes">
        <button type="button" className="botao" onClick={aoFechar}>Voltar</button>
        <button type="button" className={`botao ${perigo ? 'botao--perigo' : 'botao--principal'}`} disabled={ocupado} onClick={aoConfirmar}>{confirmar}</button>
      </div>
    </Dialogo>
  )
}
