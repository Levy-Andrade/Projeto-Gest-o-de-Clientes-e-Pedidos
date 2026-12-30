import { useEffect } from 'react'
import { Navigate, Outlet, ScrollRestoration, isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router'
import { Falha } from '../pecas/Estados'
import { situacao } from '../servicos/banco'
import { ProvedorAvisos, useAvisos } from './avisos'
import { Casca } from './Casca'
import { ReceptorDePedido } from './ReceptorDePedido'
import { ProvedorSessao, useSessao } from './sessao'
import { useTema } from './useTema'

export function Aplicacao() {
  useTema()
  return (
    <ProvedorAvisos>
      <ProvedorSessao>
        <ReceptorDePedido />
        <AvisoRecuperado />
        {/* Todo endereço aberto direto tem a chave "default". Sem trocar pela página, um abriria na altura de rolagem do outro. */}
        <ScrollRestoration getKey={({ key, pathname }) => (key === 'default' ? pathname : key)} />
        <Outlet />
      </ProvedorSessao>
    </ProvedorAvisos>
  )
}

function AvisoRecuperado() {
  const avisar = useAvisos()
  const { estado } = useSessao()
  useEffect(() => {
    if (!situacao.recuperado) return
    situacao.recuperado = false
    avisar({ tipo: 'erro', texto: 'Os dados guardados neste navegador estavam com problema. O painel recomeçou com os dados de exemplo.' })
  }, [avisar, estado])
  return null
}

export function PedeSessao() {
  const { estado, tentarDeNovo, sair } = useSessao()
  const local = useLocation()
  if (estado.fase === 'abrindo') return <div className="abrindo" role="status"><span className="so-leitor">Abrindo o painel</span></div>
  if (estado.fase === 'falhou') {
    return (
      <main className="parada">
        <h1>Não foi possível abrir o painel</h1>
        <Falha erro={estado.erro} tentar={tentarDeNovo} />
        <button type="button" className="elo" onClick={sair}>Sair e entrar de novo</button>
      </main>
    )
  }
  if (estado.fase === 'fora') {
    const de = local.pathname + local.search
    return <Navigate to="/entrar" replace state={{ de: de === '/' || estado.saiu ? undefined : de, motivo: estado.motivo }} />
  }
  return <Casca />
}

export function SoVisitante() {
  const { estado } = useSessao()
  const local = useLocation()
  if (estado.fase === 'dentro') return <Navigate to={(local.state as { de?: string } | null)?.de ?? '/'} replace />
  if (estado.fase === 'abrindo') return <div className="abrindo" role="status"><span className="so-leitor">Abrindo o painel</span></div>
  return <Outlet />
}

export function ErroDeTela() {
  const erro = useRouteError()
  const ir = useNavigate()
  useEffect(() => { if (!isRouteErrorResponse(erro)) console.error(erro) }, [erro])
  return (
    <main className="parada">
      <h1>Esta tela parou de funcionar</h1>
      <p className="texto-2">Seus dados continuam guardados. Recarregue a página ou volte para o painel.</p>
      <div className="linha">
        <button type="button" className="botao botao--principal" onClick={() => location.reload()}>Recarregar</button>
        <button type="button" className="botao" onClick={() => ir('/')}>Ir para o painel</button>
      </div>
    </main>
  )
}
