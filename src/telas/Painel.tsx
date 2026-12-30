import { ArrowDown, ArrowUp, ChevronRight, PackagePlus, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAvisos } from '../aplicacao/avisos'
import { useEmpresa } from '../aplicacao/sessao'
import { avisarMudanca, textoDoErro, useDados, useTitulo } from '../aplicacao/useDados'
import { Esqueleto, Falha } from '../pecas/Estados'
import { Foto } from '../pecas/Foto'
import { GraficoVendas } from '../pecas/GraficoVendas'
import { ICONE_STATUS, NOME_STATUS, SeloStatus } from '../pecas/Selos'
import { ehContaDaNucleo, servicos, type PeriodoResumo, type Resumo, type StatusPedido } from '../servicos'
import { formatarMoeda, formatarNumero, formatarRecente, plural } from '../uteis/formato'
import { PrimeirosPassos } from './PrimeirosPassos'
import { Repor } from './Repor'

const PERIODOS: PeriodoResumo[] = [7, 30, 90]

function Comparacao({ agora, antes, dias, dinheiro }: { agora: number; antes: number; dias: number; dinheiro?: boolean }) {
  if (antes === 0) return <span className="comparacao">Sem {dias} dias anteriores para comparar</span>
  const p = Math.round(((agora - antes) / antes) * 100)
  const valor = dinheiro ? formatarMoeda(antes) : formatarNumero(antes)
  return (
    <span className="comparacao" data-sentido={p > 0 ? 'sobe' : p < 0 ? 'desce' : undefined}>
      {p !== 0 && <b>{p > 0 ? <ArrowUp size={15} aria-hidden /> : <ArrowDown size={15} aria-hidden />}{Math.abs(p)}% {p > 0 ? 'a mais' : 'a menos'}</b>}
      {p === 0 && <b>Igual</b>} <span>antes, {valor}</span>
    </span>
  )
}

export function BotaoSimular({ pequeno }: { pequeno?: boolean }) {
  const avisar = useAvisos()
  const ir = useNavigate()
  const [ocupado, setOcupado] = useState(false)
  const simular = async () => {
    setOcupado(true)
    try {
      const p = await servicos.simularPedidoDaLoja()
      avisarMudanca()
      avisar({ texto: `Chegou um pedido da loja: ${p.codigo}, de ${p.cliente.nome}, ${formatarMoeda(p.total)}.`, acao: { rotulo: 'Abrir pedido', fazer: () => void ir(`/pedidos/${p.id}`) } })
    } catch (e) { avisar({ tipo: 'erro', texto: textoDoErro(e) }) } finally { setOcupado(false) }
  }
  return <button type="button" className={`botao${pequeno ? ' botao--pequeno' : ''}`} disabled={ocupado} onClick={() => void simular()}><ShoppingBag size={17} aria-hidden />Simular pedido da loja</button>
}

export function Painel() {
  useTitulo('Painel')
  const { usuario } = useEmpresa()
  const [busca, setBusca] = useSearchParams()
  const pedido = Number(busca.get('dias'))
  const dias = PERIODOS.find((p) => p === pedido) ?? 30
  const contar = (status: StatusPedido) => servicos.pedidos.listar({ status: [status], porPagina: 1 }).then((l) => l.total)
  const { dados, erro, carregando, recarregar } = useDados(`painel:${dias}`, async () => {
    const [resumo, pagos, separando, pendentes, clientes, produtos] = await Promise.all([
      servicos.resumo(dias), contar('Pago'), contar('Separacao'), contar('Pendente'),
      servicos.clientes.listar({ porPagina: 1 }), servicos.produtos.listar({ porPagina: 200 }),
    ])
    return { resumo, pagos, separando, pendentes, clientes: clientes.total, produtos: produtos.total, fotos: new Map(produtos.itens.map((p) => [p.id, p.cores])) }
  })

  if (!dados) return <div className="tela">{erro ? <Falha erro={erro} tentar={recarregar} /> : <Esqueleto alturas={[44, 360, 120, 300]} />}</div>
  const vazia = dados.produtos === 0 || dados.clientes === 0 || dados.resumo.ultimosPedidos.length === 0
  if (vazia) return <PrimeirosPassos produtos={dados.produtos} clientes={dados.clientes} />

  const r = dados.resumo
  const emFalta = r.estoqueBaixo.filter((e) => e.estoque === 0).length
  const tarefas = [
    { n: dados.pagos, texto: 'esperando separação', dica: 'Pagamento confirmado', para: '/pedidos?status=Pago', status: 'Pago' as const },
    { n: dados.separando, texto: 'prontos para enviar', dica: 'Em separação', para: '/pedidos?status=Separacao', status: 'Separacao' as const },
    { n: dados.pendentes, texto: 'sem pagamento', dica: 'Vale lembrar o cliente', para: '/pedidos?status=Pendente', status: 'Pendente' as const },
  ].filter((t) => t.n > 0)

  return (
    <div className="tela">
      <header className="tela__topo">
        <h1>Painel</h1>
        <div className="linha">
          <div className="segmentado" role="group" aria-label="Período">
            {PERIODOS.map((p) => <button key={p} type="button" aria-pressed={p === dias} onClick={() => setBusca(p === 30 ? {} : { dias: String(p) }, { replace: true })}>{p} dias</button>)}
          </div>
          {ehContaDaNucleo(usuario) && <BotaoSimular />}
        </div>
      </header>
      {erro && <Falha erro={erro} tentar={recarregar} />}

      <div className="painel" aria-busy={carregando}>
        <section className="folha bloco painel__vendas" aria-label="Vendas do período">
          <div className="painel__numeros">
            <dl className="painel__faturamento"><dt>Faturamento em {dias} dias</dt><dd>{formatarMoeda(r.faturamento)}</dd><dd><Comparacao agora={r.faturamento} antes={r.faturamentoAnterior} dias={dias} dinheiro /></dd></dl>
            <dl><dt>Pedidos feitos</dt><dd>{formatarNumero(r.pedidos)}</dd><dd><Comparacao agora={r.pedidos} antes={r.pedidosAnterior} dias={dias} /></dd></dl>
            <dl><dt>Valor médio</dt><dd>{formatarMoeda(r.ticketMedio)}</dd><dd><Comparacao agora={r.ticketMedio} antes={r.ticketMedioAnterior} dias={dias} dinheiro /></dd></dl>
            <dl><dt>Clientes novos</dt><dd>{formatarNumero(r.clientesNovos)}</dd><dd><Comparacao agora={r.clientesNovos} antes={r.clientesNovosAnterior} dias={dias} /></dd></dl>
          </div>
          <GraficoVendas dados={r.vendasPorDia} />
        </section>

        <section className="folha bloco cantos painel__agora" aria-labelledby="agora">
          <h2 id="agora">O que fazer agora</h2>
          {tarefas.length === 0 && emFalta === 0 && r.estoqueBaixo.length === 0
            ? <p className="texto-2">Nada esperando por você. Novos pedidos aparecem aqui.</p>
            : (
              <ul>
                {tarefas.map((t) => {
                  const Icone = ICONE_STATUS[t.status]
                  return (
                    <li key={t.para}><Link to={t.para}>
                      <span className="painel__icone" data-status={t.status}><Icone size={18} aria-hidden /></span>
                      <span><b>{plural(t.n, 'pedido', 'pedidos')} {t.n === 1 ? t.texto.replace('prontos', 'pronto') : t.texto}</b><small>{t.dica}</small></span>
                      <ChevronRight size={18} aria-hidden />
                    </Link></li>
                  )
                })}
                {r.estoqueBaixo.length > 0 && (
                  <li><Link to="/produtos?estoque=baixo">
                    <span className="painel__icone" data-status="Pendente"><PackagePlus size={18} aria-hidden /></span>
                    <span><b>{plural(r.estoqueBaixo.length, 'item', 'itens')} para repor</b><small>{emFalta > 0 ? `${emFalta} já em falta` : 'Quase acabando'}</small></span>
                    <ChevronRight size={18} aria-hidden />
                  </Link></li>
                )}
              </ul>
            )}
        </section>

        <Situacao dados={r.porStatus} dias={dias} />

        <section className="folha bloco painel__vendidos" aria-labelledby="vendidos">
          <div className="bloco__topo"><h2 id="vendidos">Mais vendidos</h2><span className="pequeno texto-3">{dias} dias</span></div>
          {r.maisVendidos.length === 0 ? <p className="texto-2">Nenhuma venda paga neste período.</p> : (
            <ol className="vendidos">
              {r.maisVendidos.map((v) => (
                <li key={v.produtoId}><Link to={`/produtos/${v.produtoId}`}>
                  <Foto src={v.imagem} largura={56} />
                  <span><b>{v.nome}</b><small>{plural(v.quantidade, 'unidade', 'unidades')}</small></span>
                  <span className="numero">{formatarMoeda(v.total)}</span>
                </Link></li>
              ))}
            </ol>
          )}
        </section>

        <section className="folha bloco painel__baixo" aria-labelledby="baixo">
          <div className="bloco__topo"><h2 id="baixo">Estoque baixo</h2>{r.estoqueBaixo.length > 5 && <Link className="elo pequeno" to="/produtos?estoque=baixo">Ver todos ({r.estoqueBaixo.length})</Link>}</div>
          {r.estoqueBaixo.length === 0 ? <p className="texto-2">Tudo com mais de 3 unidades.</p> : (
            <ul className="baixos">
              {r.estoqueBaixo.slice(0, 5).map((e) => (
                <li key={e.sku}>
                  <Foto src={dados.fotos.get(e.produtoId)?.find((c) => c.nome === e.cor)?.imagens[0]} largura={44} />
                  <span><b>{e.nome}</b><small>{e.cor}, {e.tamanho}</small></span>
                  <span className={`selo ${e.estoque === 0 ? 'selo--erro' : 'selo--alerta'}`}>{e.estoque === 0 ? 'Em falta' : `Restam ${e.estoque}`}</span>
                  <Repor sku={e.sku} nome={`${e.nome}, ${e.cor}, ${e.tamanho}`} estoque={e.estoque} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <Categorias dados={r.porCategoria} />

        <section className="folha painel__ultimos" aria-labelledby="ultimos">
          <div className="bloco__topo"><h2 id="ultimos">Últimos pedidos</h2><Link className="elo pequeno" to="/pedidos">Ver todos</Link></div>
          <table className="tabela tabela--fichas">
            <thead><tr><th>Pedido</th><th>Cliente</th><th>Quando</th><th>Situação</th><th className="numero">Total</th></tr></thead>
            <tbody>
              {r.ultimosPedidos.map((p) => (
                <tr key={p.id}>
                  <td className="principal"><Link className="codigo" to={`/pedidos/${p.id}`}>{p.codigo}</Link></td>
                  <td data-rotulo="Cliente">{p.cliente.nome}</td>
                  <td data-rotulo="Quando">{formatarRecente(p.criadoEm)}</td>
                  <td data-rotulo="Situação"><SeloStatus status={p.status} /></td>
                  <td data-rotulo="Total" className="numero">{formatarMoeda(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}

/** Esteira: os pedidos do período em cada etapa, na ordem em que acontecem. */
function Situacao({ dados, dias }: { dados: Resumo['porStatus']; dias: number }) {
  const maior = Math.max(1, ...dados.map((d) => d.quantidade))
  return (
    <section className="folha painel__situacao" aria-labelledby="situacao">
      <h2 id="situacao" className="so-leitor">Situação dos pedidos de {dias} dias</h2>
      <ol className="esteira">
        {dados.map((d) => {
          const Icone = ICONE_STATUS[d.status]
          return (
            <li key={d.status} data-status={d.status}><Link to={`/pedidos?status=${d.status}&periodo=${dias}`}>
              <span className="esteira__nome"><Icone size={17} aria-hidden />{NOME_STATUS[d.status]}</span>
              <b>{d.quantidade}</b><small>{formatarMoeda(d.total)}</small>
              <i aria-hidden><i style={{ width: `${(d.quantidade / maior) * 100}%` }} /></i>
            </Link></li>
          )
        })}
      </ol>
    </section>
  )
}

function Categorias({ dados }: { dados: Resumo['porCategoria'] }) {
  const soma = dados.reduce((s, d) => s + d.total, 0)
  const maior = Math.max(1, ...dados.map((d) => d.total))
  return (
    <section className="folha bloco painel__categorias" aria-labelledby="categorias">
      <div className="bloco__topo"><h2 id="categorias">Por categoria</h2></div>
      {dados.length === 0 ? <p className="texto-2">Nenhuma venda paga neste período.</p> : (
        <ul className="categorias">
          {dados.map((d) => (
            <li key={d.categoria}>
              <span>{d.categoria}</span><span className="numero">{formatarMoeda(d.total)} <small>{Math.round((d.total / soma) * 100)}%</small></span>
              <i aria-hidden><i style={{ width: `${(d.total / maior) * 100}%` }} /></i>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
