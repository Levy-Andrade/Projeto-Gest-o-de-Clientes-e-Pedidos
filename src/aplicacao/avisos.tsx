import { Check, CircleAlert, X } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'

export interface Aviso {
  texto: string
  tipo?: 'certo' | 'erro'
  acao?: { rotulo: string; fazer: () => void }
}
const Contexto = createContext<(a: Aviso) => void>(() => {})
export const useAvisos = () => useContext(Contexto)

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<(Aviso & { id: number })[]>([])
  const proximo = useRef(1)
  const tempos = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const fechar = useCallback((id: number) => {
    clearTimeout(tempos.current.get(id))
    tempos.current.delete(id)
    setLista((l) => l.filter((a) => a.id !== id))
  }, [])
  // Quem tem ação fica mais tempo na tela, e o ponteiro em cima segura o aviso.
  const contar = useCallback((id: number, comAcao: boolean) => {
    clearTimeout(tempos.current.get(id))
    tempos.current.set(id, setTimeout(() => fechar(id), comAcao ? 10_000 : 5500))
  }, [fechar])
  const avisar = useCallback((a: Aviso) => {
    const id = proximo.current++
    setLista((l) => [...l.slice(-2), { ...a, id }])
    contar(id, !!a.acao)
  }, [contar])
  const valor = useMemo(() => avisar, [avisar])

  return (
    <Contexto value={valor}>
      {children}
      <div className="avisos" role="region" aria-label="Avisos" aria-live="polite">
        {lista.map((a) => (
          <div
            key={a.id}
            className={a.tipo === 'erro' ? 'aviso-erro' : undefined}
            onPointerEnter={() => clearTimeout(tempos.current.get(a.id))}
            onPointerLeave={() => contar(a.id, !!a.acao)}
            onFocus={() => clearTimeout(tempos.current.get(a.id))}
            onBlur={() => contar(a.id, !!a.acao)}
          >
            {a.tipo === 'erro' ? <CircleAlert size={19} aria-hidden /> : <Check size={19} aria-hidden />}
            <p>
              {a.texto}{' '}
              {a.acao && <button type="button" onClick={() => { a.acao?.fazer(); fechar(a.id) }}>{a.acao.rotulo}</button>}
            </p>
            <button type="button" className="fechar" aria-label="Fechar aviso" onClick={() => fechar(a.id)}><X size={18} aria-hidden /></button>
          </div>
        ))}
      </div>
    </Contexto>
  )
}
