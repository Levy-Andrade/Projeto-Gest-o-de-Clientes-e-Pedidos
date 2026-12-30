import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { CONTA_DEMO, MODO_DEMO, ehContaDaNucleo, servicos } from '../servicos'
import { useAvisos } from './avisos'
import { useSessao } from './sessao'
import { avisarMudanca, textoDoErro } from './useDados'

const MARCA = '#pedido='
const VISITANTE = ['/entrar', '/criar-empresa']

/** Recebe o pedido que a loja manda no endereço (#pedido=...), importa uma vez e abre o detalhe. */
export function ReceptorDePedido() {
  const local = useLocation()
  const ir = useNavigate()
  const avisar = useAvisos()
  const { estado, entrar } = useSessao()
  const pendente = useRef<string | null>(null)
  const ocupado = useRef(false)
  const [volta, setVolta] = useState(0)

  const importar = useCallback(async (fragmento: string) => {
    try {
      const { pedido, novo } = await servicos.receberPedidoDaLoja(fragmento)
      avisarMudanca()
      await ir(`/pedidos/${pedido.id}`, { state: { daLoja: novo ? 'novo' : 'repetido' } })
    } catch (e) {
      avisar({ tipo: 'erro', texto: textoDoErro(e) })
    }
  }, [avisar, ir])

  useEffect(() => {
    if (local.hash.startsWith(MARCA)) {
      pendente.current = local.hash.slice(MARCA.length)
      // Limpa o endereço antes de tudo: recarregar ou copiar o link não importa outra vez.
      void ir({ pathname: local.pathname, search: local.search }, { replace: true, state: local.state })
      return
    }
    const fragmento = pendente.current
    if (fragmento === null || estado.fase === 'abrindo' || ocupado.current) return
    // Logo depois de entrar, a tela de entrada ainda vai redirecionar: importa só quando isso terminar.
    if (estado.fase === 'dentro' && VISITANTE.includes(local.pathname)) return
    pendente.current = null

    const entrarNaNucleo = async () => {
      ocupado.current = true
      pendente.current = fragmento // Fica guardado: a troca de sessão chama este efeito de novo, e aí ele importa.
      try {
        await entrar(CONTA_DEMO.email, CONTA_DEMO.senha)
      } catch (e) {
        pendente.current = null
        avisar({ tipo: 'erro', texto: textoDoErro(e) })
      } finally {
        ocupado.current = false
        setVolta((v) => v + 1)
      }
    }
    if (estado.fase === 'dentro' && (!MODO_DEMO || ehContaDaNucleo(estado.usuario))) void importar(fragmento)
    else if (estado.fase === 'dentro') {
      avisar({
        tipo: 'erro', texto: 'Este pedido é da loja Núcleo, e você está em outra empresa.',
        acao: { rotulo: 'Abrir na conta da Núcleo', fazer: () => void entrarNaNucleo() },
      })
    } else if (MODO_DEMO) void entrarNaNucleo()
    else pendente.current = fragmento // Com servidor a pessoa entra com a própria conta e o pedido abre em seguida.
  }, [local, estado, volta, ir, avisar, entrar, importar])
  return null
}
