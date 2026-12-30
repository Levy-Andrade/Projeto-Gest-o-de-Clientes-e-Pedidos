import { Boxes, ClipboardList, ExternalLink, LayoutDashboard, LogOut, Menu, Monitor, Moon, Plus, Search, Settings, Sun, Users, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { MODO_DEMO, URL_LOJA, ehContaDaNucleo } from '../servicos'
import { BuscaGlobal } from './BuscaGlobal'
import { Rodape } from './Rodape'
import { useEmpresa, useSessao } from './sessao'
import { useTema, type EscolhaTema } from './useTema'

const TELAS = [
  { para: '/', nome: 'Painel', Icone: LayoutDashboard },
  { para: '/pedidos', nome: 'Pedidos', Icone: ClipboardList },
  { para: '/clientes', nome: 'Clientes', Icone: Users },
  { para: '/produtos', nome: 'Produtos', Icone: Boxes },
  { para: '/configuracoes', nome: 'Configurações', Icone: Settings },
]
const TEMAS: { id: EscolhaTema; nome: string; Icone: typeof Sun }[] = [
  { id: 'claro', nome: 'Claro', Icone: Sun }, { id: 'escuro', nome: 'Escuro', Icone: Moon }, { id: 'sistema', nome: 'Seguir o aparelho', Icone: Monitor },
]
const ehMac = /Mac|iPhone|iPad/.test(navigator.userAgent)

function EscolherTema() {
  const [tema, trocar] = useTema()
  return (
    <div className="temas" role="group" aria-label="Tema">
      {TEMAS.map(({ id, nome, Icone }) => (
        <button key={id} type="button" aria-pressed={tema === id} aria-label={nome} title={nome} onClick={() => trocar(id)}><Icone size={17} aria-hidden /></button>
      ))}
    </div>
  )
}

export function Casca() {
  const { usuario, empresa } = useEmpresa()
  const { sair } = useSessao()
  const [buscando, setBuscando] = useState(false)
  const [menu, setMenu] = useState(false)
  const local = useLocation()
  const principal = useRef<HTMLElement>(null)
  const primeira = useRef(true)

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando(true) }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  // Ao trocar de tela o foco vai para o conteúdo, para quem usa teclado ou leitor de tela não ficar perdido no menu.
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return }
    principal.current?.focus({ preventScroll: true })
  }, [local.pathname])

  const fecharBusca = useCallback(() => setBuscando(false), [])
  const lojaAberta = URL_LOJA && ehContaDaNucleo(usuario)

  const conta = (
    <div className="lateral__conta">
      {lojaAberta && <a className="lateral__loja" href={URL_LOJA} target="_blank" rel="noopener"><ExternalLink size={17} aria-hidden />Abrir a loja</a>}
      <EscolherTema />
      <div className="lateral__pessoa">
        <span><b className="elipse">{usuario.nome}</b><small>{usuario.perfil}</small></span>
        <button type="button" className="botao-icone" aria-label="Sair" title="Sair" onClick={sair}><LogOut size={18} aria-hidden /></button>
      </div>
    </div>
  )

  return (
    <div className="casca">
      <a className="pular" href="#conteudo" onClick={(e) => { e.preventDefault(); principal.current?.focus() }}>Ir para o conteúdo</a>
      <aside className="lateral">
        <Link to="/" className="marca"><span className="marca__letra cantos" aria-hidden>{empresa.nome.charAt(0).toUpperCase()}</span><span className="elipse">{empresa.nome}</span></Link>
        <Link to="/pedidos/novo" className="botao botao--principal botao--largo"><Plus size={18} aria-hidden />Novo pedido</Link>
        <nav aria-label="Principal">
          {TELAS.map(({ para, nome, Icone }) => <NavLink key={para} to={para} end={para === '/'}><Icone size={19} aria-hidden />{nome}</NavLink>)}
        </nav>
        {conta}
      </aside>

      <div className="casca__corpo">
        <header className="topo">
          <Link to="/" className="marca marca--topo"><span className="marca__letra cantos" aria-hidden>{empresa.nome.charAt(0).toUpperCase()}</span><span className="elipse">{empresa.nome}</span></Link>
          <button type="button" className="topo__busca" onClick={() => setBuscando(true)} aria-label="Buscar pedido, cliente, produto ou tela">
            <Search size={18} aria-hidden /><span>Buscar pedido, cliente ou produto</span><kbd>{ehMac ? '⌘ K' : 'Ctrl K'}</kbd>
          </button>
          {MODO_DEMO && <Link className="topo__modo" to="/configuracoes" title="Os dados ficam só neste navegador">Demonstração</Link>}
          <button type="button" className="botao-icone topo__menu" aria-label={menu ? 'Fechar menu' : 'Abrir menu'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}</button>
          {menu && (
            // O clique que chega aqui vem de um link ou botão de dentro, que já respondem ao teclado.
            <div className="topo__gaveta" onClickCapture={(e) => { if ((e.target as HTMLElement).closest('a')) setMenu(false) }} role="presentation">
              <Link to="/configuracoes"><Settings size={19} aria-hidden />Configurações</Link>
              {conta}
            </div>
          )}
        </header>
        <main id="conteudo" ref={principal} tabIndex={-1}><Outlet /></main>
        <Rodape />
      </div>

      <nav className="barra" aria-label="Principal, no celular">
        {[TELAS[0], TELAS[1]].map((t) => t && <NavLink key={t.para} to={t.para} end={t.para === '/'}><t.Icone size={21} aria-hidden />{t.nome}</NavLink>)}
        <Link to="/pedidos/novo" className="barra__novo" aria-label="Novo pedido"><Plus size={24} aria-hidden /></Link>
        {[TELAS[2], TELAS[3]].map((t) => t && <NavLink key={t.para} to={t.para}><t.Icone size={21} aria-hidden />{t.nome}</NavLink>)}
      </nav>
      {buscando && <BuscaGlobal aoFechar={fecharBusca} telas={TELAS} />}
    </div>
  )
}
