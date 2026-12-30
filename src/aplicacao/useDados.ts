import { useCallback, useEffect, useRef, useState } from 'react'
import { ErroServico } from '../servicos'
import { CHAVE_DADOS } from '../servicos/banco'

const MUDOU = 'gestao:mudou'
/** Avisa as telas abertas de que algo foi alterado, para buscarem de novo. */
export const avisarMudanca = () => window.dispatchEvent(new Event(MUDOU))

export const textoDoErro = (e: unknown) => (e instanceof ErroServico ? e.message : 'Algo deu errado. Tente de novo.')

interface Estado<T> { chave: string; dados: T | null; erro: ErroServico | null }

/**
 * Busca dados e refaz a busca quando a `chave` muda, quando algo é alterado ou quando outra aba altera.
 * Durante a nova busca os dados antigos continuam na tela, para nada piscar.
 */
export function useDados<T>(chave: string, buscar: () => Promise<T>) {
  const [estado, setEstado] = useState<Estado<T>>({ chave: '', dados: null, erro: null })
  const [volta, setVolta] = useState(0)
  const funcao = useRef(buscar)
  useEffect(() => { funcao.current = buscar })

  useEffect(() => {
    let vale = true
    funcao.current().then(
      (dados) => { if (vale) setEstado({ chave, dados, erro: null }) },
      (e: unknown) => {
        if (vale) setEstado((antes) => ({ chave, dados: antes.chave === chave ? antes.dados : null, erro: e instanceof ErroServico ? e : new ErroServico(0, textoDoErro(e)) }))
      },
    )
    return () => { vale = false }
  }, [chave, volta])

  const recarregar = useCallback(() => setVolta((v) => v + 1), [])
  useEffect(() => {
    const outraAba = (e: StorageEvent) => { if (e.key === CHAVE_DADOS) recarregar() }
    window.addEventListener(MUDOU, recarregar)
    window.addEventListener('storage', outraAba)
    return () => {
      window.removeEventListener(MUDOU, recarregar)
      window.removeEventListener('storage', outraAba)
    }
  }, [recarregar])

  return { dados: estado.dados, erro: estado.erro, carregando: estado.chave !== chave, recarregar }
}

/** Repete o valor com um pequeno atraso, para a busca não rodar a cada tecla. */
export function useAtraso<T>(valor: T, ms = 220): T {
  const [atrasado, setAtrasado] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return atrasado
}

export function useTitulo(titulo: string) {
  useEffect(() => { document.title = `${titulo} | Gestão de Clientes e Pedidos` }, [titulo])
}
