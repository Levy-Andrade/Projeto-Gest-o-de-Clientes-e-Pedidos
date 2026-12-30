import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { SESSAO_VENCIDA, servicos, type CadastroEntrada, type Empresa, type ErroServico, type SessaoPainel, type Usuario } from '../servicos'
import { SEGMENTOS, type DefinicaoSegmento } from '../uteis/segmentos'

type Estado =
  | { fase: 'abrindo' }
  | { fase: 'fora'; motivo?: string; saiu?: boolean }
  | { fase: 'falhou'; erro: ErroServico }
  | { fase: 'dentro'; usuario: Usuario; empresa: Empresa }

interface Valor {
  estado: Estado
  entrar(email: string, senha: string): Promise<void>
  cadastrar(dados: CadastroEntrada): Promise<void>
  sair(): void
  tentarDeNovo(): void
  trocarEmpresa(e: Empresa): void
}
const Contexto = createContext<Valor | null>(null)

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>(() => (servicos.temSessao() ? { fase: 'abrindo' } : { fase: 'fora' }))
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    if (!servicos.temSessao()) return
    let vale = true
    servicos.eu().then(
      (d) => { if (vale) setEstado({ fase: 'dentro', ...d }) },
      (erro: ErroServico) => { if (vale) setEstado(erro.status === 401 ? { fase: 'fora' } : { fase: 'falhou', erro }) },
    )
    return () => { vale = false }
  }, [tentativa])

  useEffect(() => {
    const venceu = () => setEstado({ fase: 'fora', motivo: 'Sua sessão terminou. Entre de novo.' })
    window.addEventListener(SESSAO_VENCIDA, venceu)
    return () => window.removeEventListener(SESSAO_VENCIDA, venceu)
  }, [])

  const abrir = useCallback((s: SessaoPainel) => setEstado({ fase: 'dentro', usuario: s.usuario, empresa: s.empresa }), [])
  const valor = useMemo<Valor>(() => ({
    estado,
    entrar: async (email, senha) => abrir(await servicos.entrar(email, senha)),
    cadastrar: async (dados) => abrir(await servicos.cadastrar(dados)),
    sair: () => { servicos.sair(); setEstado({ fase: 'fora', saiu: true }) },
    tentarDeNovo: () => { setEstado({ fase: 'abrindo' }); setTentativa((t) => t + 1) },
    trocarEmpresa: (empresa) => setEstado((e) => (e.fase === 'dentro' ? { ...e, empresa } : e)),
  }), [estado, abrir])
  return <Contexto value={valor}>{children}</Contexto>
}

export function useSessao(): Valor {
  const v = useContext(Contexto)
  if (!v) throw new Error('useSessao precisa do ProvedorSessao')
  return v
}

/** Para telas internas, onde sempre há alguém logado. */
export function useEmpresa(): { usuario: Usuario; empresa: Empresa; ramo: DefinicaoSegmento; administrador: boolean } {
  const { estado } = useSessao()
  if (estado.fase !== 'dentro') throw new Error('Tela interna aberta sem sessão')
  return { usuario: estado.usuario, empresa: estado.empresa, ramo: SEGMENTOS[estado.empresa.segmento] ?? SEGMENTOS.outro, administrador: estado.usuario.perfil === 'Administrador' }
}
