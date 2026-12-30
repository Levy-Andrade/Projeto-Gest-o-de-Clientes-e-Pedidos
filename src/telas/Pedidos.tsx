import { ArrowDown, ArrowUp, Columns3, Download, Rows3, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ROTULO_PAGAMENTO, TODOS_STATUS } from '../../compartilhado/regras.js'
import { diaBrasilia } from '../../compartilhado/resumo.js'
import { useAvisos } from '../aplicacao/avisos'
import { textoDoErro, useAtraso, useDados, useTitulo } from '../aplicacao/useDados'
import { useStatus } from '../aplicacao/useStatus'
import { Esqueleto, Falha, Vazio } from '../pecas/Estados'
import { Paginacao } from '../pecas/Paginacao'
import { NOME_STATUS, SeloStatus } from '../pecas/Selos'
import { servicos, type FiltroPedidos, type OrdemPedidos, type Pedido, type StatusPedido } from '../servicos'
import { baixarTexto, montarCsv } from '../uteis/csv'
import { formatarDataHora, formatarMoeda, formatarRecente, plural } from '../uteis/formato'
import { Quadro } from './Quadro'

const POR_PAGINA = 15
const ORDENS: OrdemPedidos[] = ['criadoEm', '-criadoEm', 'total', '-total', 'codigo', '-codigo', 'cliente', '-cliente']
const DIA = /^\d{4}-\d{2}-\d{2}$/
const diasAtras = (n: number) => diaBrasilia(new Date(Date.now() - n * 86_400_000))

/** Os filtros moram no endereço: dá para voltar, recarregar e mandar o link para alguém da equipe. */
function lerFiltros(p: URLSearchParams) {
  const status = (p.get('status') ?? '').split(',').filter((s): s is StatusPedido => (TODOS_STATUS as readonly string[]).includes(s))
  const origem = p.get('origem') === 'loja' ? 'loja' as const : p.get('origem') === 'painel' ? 'painel' as const : undefined
  const periodo = p.get('periodo') ?? ''
  const data = (k: string) => { const v = p.get(k) ?? ''; return DIA.test(v) ? v : undefined }
  const n = Number(periodo)
  const intervalo = periodo === 'datas' ? { de: data('de'), ate: data('ate') } : n >= 1 && n <= 365 ? { de: diasAtras(n - 1), ate: undefined } : { de: undefined, ate: undefined }
  const ordem = ORDENS.find((o) => o === p.get('ordem')) ?? '-criadoEm'
  const visao = p.get('visao') === 'tabela' || (p.get('visao') !== 'quadro' && status.length > 0) ? 'tabela' as const : 'quadro' as const
  const filtro: FiltroPedidos = {
    ordem,
    ...(status.length ? { status } : {}), ...(origem ? { origem } : {}),
    ...(intervalo.de ? { de: intervalo.de } : {}), ...(intervalo.ate ? { ate: intervalo.ate } : {}),
    ...(p.get('busca') ? { busca: p.get('busca') ?? '' } : {}),
  }
  return { filtro, status, origem, periodo, ordem, visao, pagina: Math.max(1, Number(p.get('pagina')) || 1), busca: p.get('busca') ?? '', de: data('de') ?? '', ate: data('ate') ?? '' }
}

export function Pedidos() {
  useTitulo('Pedidos')
  const [p, setP] = useSearchParams()
  const f = lerFiltros(p)
  const avisar = useAvisos()
  const [texto, setTexto] = useState(f.busca)
  const atrasado = useAtraso(texto)
  const [baixando, setBaixando] = useState(false)

  const mudar = (novos: Record<string, string | undefined>) => setP((antes) => {
    const n = new URLSearchParams(antes)
    for (const [k, v] of Object.entries({ pagina: undefined, ...novos })) { if (v) n.set(k, v); else n.delete(k) }
    return n
  }, { replace: true })

  useEffect(() => {
    setP((antes) => {
      if ((antes.get('busca') ?? '') === atrasado.trim()) return antes
      const n = new URLSearchParams(antes)
      if (atrasado.trim()) n.set('busca', atrasado.trim()); else n.delete('busca')
      n.delete('pagina')
      return n
    }, { replace: true })
  }, [atrasado, setP])

  const exportar = async () => {
    setBaixando(true)
    try {
      const todos: Pedido[] = []
      for (let pagina = 1, paginas = 1; pagina <= paginas; pagina++) {
        const l = await servicos.pedidos.listar({ ...f.filtro, pagina, porPagina: 200 })
        todos.push(...l.itens)
        paginas = l.paginas
      }
      baixarTexto(`pedidos-${diaBrasilia(new Date())}.csv`, montarCsv(
        ['Pedido', 'Data', 'Cliente', 'E-mail', 'Origem', 'Situação', 'Pagamento', 'Itens', 'Subtotal', 'Desconto', 'Desconto Pix', 'Frete', 'Total'],
        todos.map((x) => [
          x.codigo, formatarDataHora(x.criadoEm).replace(' às', ''), x.cliente.nome, x.cliente.email, x.origem === 'loja' ? 'Loja' : 'Painel', NOME_STATUS[x.status],
          ROTULO_PAGAMENTO[x.pagamento.forma], x.itens.map((i) => `${i.quantidade}x ${i.nome} ${i.cor} ${i.tamanho}`).join(', '), x.subtotal, x.desconto, x.descontoPix, x.frete, x.total,
        ]),
      ))
      avisar({ texto: `Planilha com ${plural(todos.length, 'pedido', 'pedidos')} baixada.` })
    } catch (e) { avisar({ tipo: 'erro', texto: textoDoErro(e) }) } finally { setBaixando(false) }
  }

  const filtrando = !!(f.busca || f.status.length || f.origem || f.periodo)
  const limpar = () => { setTexto(''); setP(f.visao === 'tabela' ? { visao: 'tabela' } : {}, { replace: true }) }

  return (
    <div className={`tela${f.visao === 'quadro' ? ' tela--cheia' : ''}`}>
      <header className="tela__topo">
        <h1>Pedidos</h1>
        <div className="linha">
          <button type="button" className="botao" disabled={baixando} onClick={() => void exportar()}><Download size={17} aria-hidden />Baixar planilha</button>
        </div>
      </header>
      <div className="filtros" role="search" aria-label="Filtrar pedidos">
        <label className="com-icone filtros__busca"><span className="so-leitor">Buscar por código ou cliente</span><Search size={18} aria-hidden /><input className="entrada" type="search" placeholder="Código ou cliente" value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <label><span className="so-leitor">Origem</span>
          <select className="entrada" value={f.origem ?? ''} onChange={(e) => mudar({ origem: e.target.value })}><option value="">Todas as origens</option><option value="loja">Da loja</option><option value="painel">Do painel</option></select></label>
        <label><span className="so-leitor">Período</span>
          <select className="entrada" value={['1', '7', '30', '90', 'datas'].includes(f.periodo) ? f.periodo : ''} onChange={(e) => mudar({ periodo: e.target.value, de: undefined, ate: undefined })}>
            <option value="">Todo o período</option><option value="1">Hoje</option><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option><option value="datas">Escolher datas</option>
          </select></label>
        {f.periodo === 'datas' && <>
          <label><span className="so-leitor">De</span><input className="entrada" type="date" value={f.de} max={f.ate || undefined} onChange={(e) => mudar({ de: e.target.value })} /></label>
          <label><span className="so-leitor">Até</span><input className="entrada" type="date" value={f.ate} min={f.de || undefined} onChange={(e) => mudar({ ate: e.target.value })} /></label>
        </>}
        {filtrando && <button type="button" className="botao botao--leve" onClick={limpar}>Limpar filtros</button>}
        <div className="segmentado filtros__visao" role="group" aria-label="Ver como">
          <button type="button" aria-pressed={f.visao === 'quadro'} onClick={() => mudar({ visao: 'quadro', status: undefined })}><Columns3 size={17} aria-hidden />Quadro</button>
          <button type="button" aria-pressed={f.visao === 'tabela'} onClick={() => mudar({ visao: 'tabela' })}><Rows3 size={17} aria-hidden />Tabela</button>
        </div>
      </div>
      {f.visao === 'quadro' ? <Quadro filtro={f.filtro} filtrando={filtrando} aoLimpar={limpar} /> : (
        <>
          <div className="fichas" role="group" aria-label="Situação">
            <button type="button" aria-pressed={f.status.length === 0} onClick={() => mudar({ visao: 'tabela', status: undefined })}>Todos</button>
            {TODOS_STATUS.map((s) => {
              const ligado = f.status.includes(s)
              return <button key={s} type="button" aria-pressed={ligado} onClick={() => mudar({ visao: 'tabela', status: TODOS_STATUS.filter((x) => (x === s ? !ligado : f.status.includes(x))).join(',') })}>{NOME_STATUS[s]}</button>
            })}
          </div>
          <Tabela filtro={{ ...f.filtro, pagina: f.pagina, porPagina: POR_PAGINA }} ordem={f.ordem} filtrando={filtrando} aoOrdenar={(ordem) => mudar({ ordem: ordem === '-criadoEm' ? undefined : ordem })} irPara={(n) => mudar({ pagina: String(n) })} aoLimpar={limpar} />
        </>
      )}
    </div>
  )
}

function Tabela({ filtro, ordem, filtrando, aoOrdenar, irPara, aoLimpar }: {
  filtro: FiltroPedidos; ordem: OrdemPedidos; filtrando: boolean; aoOrdenar: (o: OrdemPedidos) => void; irPara: (n: number) => void; aoLimpar: () => void
}) {
  const ir = useNavigate()
  const { avancar, ocupado } = useStatus()
  const { dados, erro, carregando, recarregar } = useDados(`pedidos:${JSON.stringify(filtro)}`, () => servicos.pedidos.listar(filtro))
  if (erro && !dados) return <Falha erro={erro} tentar={recarregar} />
  if (!dados) return <div className="folha bloco"><Esqueleto /></div>
  if (dados.total === 0) {
    return <div className="folha">{filtrando
      ? <Vazio titulo="Nenhum pedido com estes filtros" acao={<button type="button" className="botao" onClick={aoLimpar}>Limpar filtros</button>}>Tente outro período ou confira o código.</Vazio>
      : <Vazio titulo="Ainda não há pedidos" acao={<Link className="botao botao--principal" to="/pedidos/novo">Registrar pedido</Link>}>Eles aparecem aqui assim que alguém comprar ou você registrar uma venda.</Vazio>}</div>
  }
  const cabeca = (campo: 'criadoEm' | 'total' | 'codigo' | 'cliente', nome: string, numero = false) => {
    const sobe = ordem === campo
    const desce = ordem === `-${campo}`
    return (
      <th className={numero ? 'numero' : undefined} aria-sort={sobe ? 'ascending' : desce ? 'descending' : undefined}>
        <button type="button" onClick={() => aoOrdenar(desce ? campo : sobe ? `-${campo}` : campo === 'criadoEm' || campo === 'total' ? `-${campo}` : campo)}>{nome}{sobe && <ArrowUp size={14} aria-hidden />}{desce && <ArrowDown size={14} aria-hidden />}</button>
      </th>
    )
  }
  return (
    <div className="folha" aria-busy={carregando}>
      <div className="tabela-rolo">
        <table className="tabela tabela--fichas">
          <caption className="so-leitor">Pedidos</caption>
          <thead><tr>{cabeca('codigo', 'Pedido')}{cabeca('cliente', 'Cliente')}{cabeca('criadoEm', 'Data')}<th>Origem</th><th>Pagamento</th><th>Situação</th>{cabeca('total', 'Total', true)}<th><span className="so-leitor">Próximo passo</span></th></tr></thead>
          <tbody>
            {dados.itens.map((x) => (
              // A linha toda abre o pedido com o mouse; pelo teclado o caminho é o link do código.
              <tr key={x.id} className="clicavel" onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) void ir(`/pedidos/${x.id}`) }}>
                <td className="principal"><Link className="codigo" to={`/pedidos/${x.id}`}>{x.codigo}</Link></td>
                <td data-rotulo="Cliente">{x.cliente.nome}</td>
                <td data-rotulo="Data">{formatarRecente(x.criadoEm)}</td>
                <td data-rotulo="Origem" className="so-largo">{x.origem === 'loja' ? 'Loja' : 'Painel'}</td>
                <td data-rotulo="Pagamento" className="so-largo">{ROTULO_PAGAMENTO[x.pagamento.forma]}</td>
                <td data-rotulo="Situação"><SeloStatus status={x.status} /></td>
                <td data-rotulo="Total" className="numero forte">{formatarMoeda(x.total)}</td>
                <td className="numero sem-rotulo"><BotaoAvancar pedido={x} ocupado={ocupado === x.id} avancar={avancar} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Paginacao lista={dados} irPara={irPara} />
    </div>
  )
}

const CURTO: Partial<Record<StatusPedido, string>> = { Pendente: 'Confirmar', Pago: 'Separar', Separacao: 'Enviar', Enviado: 'Entregar' }
export function BotaoAvancar({ pedido, ocupado, avancar }: { pedido: Pedido; ocupado: boolean; avancar: (p: Pedido) => Promise<boolean> }) {
  const nome = CURTO[pedido.status]
  if (!nome) return null
  return <button type="button" className="botao botao--pequeno" disabled={ocupado} aria-label={`${nome} ${pedido.codigo}`} title={pedido.status === 'Pendente' ? 'Confirmar pagamento' : undefined} onClick={() => void avancar(pedido)}>{nome}</button>
}
