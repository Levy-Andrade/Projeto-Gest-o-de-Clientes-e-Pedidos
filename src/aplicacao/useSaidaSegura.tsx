import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { useBlocker } from 'react-router'
import { Confirmar } from '../pecas/Dialogo'

/** Pergunta antes de sair de um formulário com alterações. Chame `liberar` antes de navegar depois de salvar. */
export function useSaidaSegura(sujo: boolean): { liberar: () => void; pergunta: ReactNode } {
  const livre = useRef(false)
  const bloqueio = useBlocker(useCallback(
    ({ currentLocation: de, nextLocation: para }: { currentLocation: { pathname: string; search: string }; nextLocation: { pathname: string; search: string } }) =>
      sujo && !livre.current && (de.pathname !== para.pathname || de.search !== para.search), [sujo]))
  useEffect(() => {
    if (!sujo) return
    const antes = (e: BeforeUnloadEvent) => { if (!livre.current) e.preventDefault() }
    window.addEventListener('beforeunload', antes)
    return () => window.removeEventListener('beforeunload', antes)
  }, [sujo])
  return {
    liberar: () => { livre.current = true },
    pergunta: bloqueio.state === 'blocked' && (
      <Confirmar titulo="Sair sem salvar?" confirmar="Sair sem salvar" perigo aoConfirmar={() => bloqueio.proceed()} aoFechar={() => bloqueio.reset()}>
        <p>O que você preencheu nesta tela será perdido.</p>
      </Confirmar>
    ),
  }
}
