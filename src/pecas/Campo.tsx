import { CircleAlert } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import type { ErroServico } from '../servicos'

interface Ligacao { id: string; 'aria-invalid': boolean | undefined; 'aria-describedby': string | undefined }

export function Campo({ rotulo, dica, erro, opcional, children }: {
  rotulo: string; dica?: string | undefined; erro?: string | undefined; opcional?: boolean; children: (ligar: Ligacao) => ReactNode
}) {
  const id = useId()
  const descritos = [dica && `${id}-dica`, erro && `${id}-erro`].filter(Boolean).join(' ')
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}{opcional && <span className="texto-3"> (opcional)</span>}</label>
      {children({ id, 'aria-invalid': erro ? true : undefined, 'aria-describedby': descritos || undefined })}
      {dica && !erro && <p className="dica" id={`${id}-dica`}>{dica}</p>}
      {erro && <MensagemErro id={`${id}-erro`}>{erro}</MensagemErro>}
    </div>
  )
}

export function MensagemErro({ id, children }: { id?: string; children: ReactNode }) {
  return <p className="erro" id={id}><CircleAlert size={15} aria-hidden /><span>{children}</span></p>
}

export type Erros = Record<string, string>
export function errosPorCampo(e: ErroServico): Erros {
  return Object.fromEntries(e.erros.map((x) => [x.campo, x.mensagem]))
}

/** Leva a pessoa ao primeiro campo com problema. */
export function focarPrimeiroErro(raiz: HTMLElement | null) {
  const antes = document.activeElement
  // Se a pessoa já foi para outro campo nesse meio tempo, o foco fica onde está.
  requestAnimationFrame(() => {
    if (document.activeElement === antes) raiz?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  })
}
