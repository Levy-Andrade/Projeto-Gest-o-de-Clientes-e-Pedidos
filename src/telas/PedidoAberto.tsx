import { ArrowLeft, Check, Copy, Store, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ROTULO_PAGAMENTO, STATUS_EM_ORDEM, podeCancelar } from '../../compartilhado/regras.js'
import { useEmpresa } from '../aplicacao/sessao'
import { useDados, useTitulo } from '../aplicacao/useDados'
import { useStatus } from '../aplicacao/useStatus'
import { Confirmar } from '../pecas/Dialogo'
import { Esqueleto, Falha } from '../pecas/Estados'
import { Foto } from '../pecas/Foto'
import { ACAO_AVANCAR, ICONE_STATUS, NOME_STATUS, SeloPagamento, SeloStatus } from '../pecas/Selos'
import { servicos, type Endereco, type Pedido, type StatusPedido } from '../servicos'
import { formatarDataHora, formatarMoeda, plural } from '../uteis/formato'
import { Impressao, imprimir } from './Impressao'

export function linhasDoEndereco(e: Endereco | null): string[] {
  if (!e) return []
  return [
    [e.rua, e.numero].filter(Boolean).join(', ') + (e.complemento ? `, ${e.complemento}` : ''),
    e.bairro, [e.cidade, e.uf].filter(Boolean).join(', '), e.cep && `CEP ${e.cep}`,
  ].filter((l): l is string => !!l)
}

function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [feito, setFeito] = useState(false)
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setFeito(true); setTimeout(() => setFeito(false), 1800) } catch { /* sem permissão: o texto continua selecionável */ }
  }
  return <button type="button" className="botao-icone botao-icone--mini" aria-label={feito ? 'Copiado' : rotulo} title={rotulo} onClick={() => void copiar()}>{feito ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}</button>
}

export function Valores({ v }: { v: Pick<Pedido, 'subtotal' | 'desconto' | 'descontoPix' | 'frete' | 'total' | 'cupom'> }) {
  return (
    <dl className="valores">
      <div><dt>Subtotal</dt><dd>{formatarMoeda(v.subtotal)}</dd></div>
      {v.desconto > 0 && <div><dt>Cupom {v.cupom}</dt><dd>- {formatarMoeda(v.desconto)}</dd></div>}
      {v.descontoPix > 0 && <div><dt>5% no Pix</dt><dd>- {formatarMoeda(v.descontoPix)}</dd></div>}
      <div><dt>Frete</dt><dd>{v.frete === 0 ? 'Grátis' : formatarMoeda(v.frete)}</dd></div>
      <div className="valores__total"><dt>Total</dt><dd>{formatarMoeda(v.total)}</dd></div>
    </dl>
  )
}

export function PedidoAberto() {
  const { id } = useParams()
  const n = Number(id)
  const local = useLocation()
  const daLoja = (local.state as { daLoja?: 'novo' | 'repetido' } | null)?.daLoja
  const { empresa } = useEmpresa()
  const { mudar, avancar, ocupado } = useStatus()
  const [cancelando, setCancelando] = useState(false)
  const { dados: p, erro, recarregar } = useDados(`pedido:${n}`, () => servicos.pedidos.abrir(n))
  useTitulo(p ? `Pedido ${p.codigo}` : 'Pedido')

  const voltar = <Link to="/pedidos" className="elo linha voltar"><ArrowLeft size={17} aria-hidden />Pedidos</Link>
  if (erro && !p) return <div className="tela">{voltar}<Falha erro={erro} tentar={recarregar} voltar={{ para: '/pedidos', rotulo: 'Ver todos os pedidos' }} /></div>
  if (!p || p.id !== n) return <div className="tela">{voltar}<Esqueleto alturas={[60, 90, 320]} /></div>

  const unidades = p.itens.reduce((s, i) => s + i.quantidade, 0)
  const acao = ACAO_AVANCAR[p.status]
  const endereco = linhasDoEndereco(p.endereco)
  return (
    <div className="tela">
      {voltar}
      {daLoja && (
        <div className="aviso" role="status"><Store size={20} aria-hidden /><div>
          <b>Este pedido veio da loja.</b> {daLoja === 'novo' ? 'Os valores foram calculados de novo pelo catálogo do painel, e o estoque já baixou.' : 'Ele já estava aqui, então nada foi repetido.'}
        </div></div>
      )}
      <header className="tela__topo">
        <div className="pilha pilha--curta">
          <h1 className="linha">{p.codigo}<SeloStatus status={p.status} /></h1>
          <p className="texto-2">{formatarDataHora(p.criadoEm)}, {p.origem === 'loja' ? 'pela loja virtual' : 'registrado no painel'}</p>
        </div>
        <div className="linha">
          <button type="button" className="botao" onClick={() => imprimir('etiqueta')}><Printer size={17} aria-hidden />Etiqueta</button>
          <button type="button" className="botao" onClick={() => imprimir('romaneio')}><Printer size={17} aria-hidden />Romaneio</button>
        </div>
      </header>

      <section className="folha bloco andamento" aria-label="Andamento">
        <Trilho status={p.status} historico={p.historico} />
        {(acao || podeCancelar(p.status)) && (
          <div className="linha andamento__acoes">
            {podeCancelar(p.status) && <button type="button" className="botao botao--perigo" onClick={() => setCancelando(true)}>Cancelar pedido</button>}
            {acao && <button type="button" className="botao botao--principal" disabled={ocupado === p.id} onClick={() => void avancar(p)}>{acao}</button>}
          </div>
        )}
      </section>

      <div className="duas-colunas">
        <div className="pilha">
          <section className="folha" aria-labelledby="itens">
            <div className="bloco bloco--curto"><h2 id="itens">{plural(unidades, 'item', 'itens')}</h2></div>
            <ul className="itens">
              {p.itens.map((i) => (
                <li key={i.sku}>
                  <Foto src={i.imagem} largura={64} />
                  <div><Link className="codigo" to={`/produtos/${i.produtoId}`}>{i.nome}</Link><small>{i.cor}, {i.tamanho}</small><small className="texto-3">SKU {i.sku}</small></div>
                  <span className="itens__conta">{i.quantidade} x {formatarMoeda(i.precoUnitario)}</span>
                  <b className="numero">{formatarMoeda(i.total)}</b>
                </li>
              ))}
            </ul>
            <div className="bloco bloco--valores"><Valores v={p} /></div>
          </section>
          {p.observacoes && <section className="folha bloco"><h2>Observações</h2><p className="quebra">{p.observacoes}</p></section>}
        </div>
        <div className="pilha">
          <section className="folha bloco" aria-labelledby="cliente">
            <div className="bloco__topo"><h2 id="cliente">Cliente</h2><Link className="elo pequeno" to={`/clientes/${p.clienteId}`}>Abrir cadastro</Link></div>
            <p className="forte">{p.cliente.nome}</p>
            {p.cliente.email ? <p className="linha linha--colada"><a className="quebra" href={`mailto:${p.cliente.email}`}>{p.cliente.email}</a><Copiar texto={p.cliente.email} rotulo="Copiar e-mail" /></p> : <p className="texto-3">A loja não envia e-mail e telefone por link.</p>}
            {p.cliente.telefone && <p>{p.cliente.telefone}</p>}
            {endereco.length > 0 && (
              <div className="entrega"><h3 className="linha linha--colada">Entrega<Copiar texto={endereco.join('\n')} rotulo="Copiar endereço" /></h3><address>{endereco.map((l) => <span key={l}>{l}</span>)}</address></div>
            )}
          </section>
          <section className="folha bloco" aria-labelledby="pagamento">
            <div className="bloco__topo"><h2 id="pagamento">Pagamento</h2><SeloPagamento situacao={p.pagamento.situacao} /></div>
            <p>{ROTULO_PAGAMENTO[p.pagamento.forma]}, {formatarMoeda(p.total)}</p>
            {p.pagamento.provedor === 'demonstracao' && <p className="pequeno texto-3">Pagamento de demonstração. Nenhum valor é cobrado.</p>}
          </section>
          <section className="folha bloco" aria-labelledby="historico">
            <h2 id="historico">Linha do tempo</h2>
            <ol className="tempo">
              {[...p.historico].reverse().map((h) => (
                <li key={h.status + h.em} data-status={h.status}><b>{h.status === 'Pendente' ? 'Pedido feito' : h.status === 'Pago' ? 'Pagamento confirmado' : NOME_STATUS[h.status]}</b><small>{formatarDataHora(h.em)}{h.por !== 'Pagamento' && `, por ${h.por}`}</small></li>
              ))}
            </ol>
          </section>
        </div>
      </div>
      {cancelando && (
        <Confirmar titulo={`Cancelar ${p.codigo}?`} confirmar="Cancelar pedido" perigo ocupado={ocupado === p.id} aoFechar={() => setCancelando(false)} aoConfirmar={() => void mudar(p, 'Cancelado').then(() => setCancelando(false))}>
          <p>{plural(unidades, 'item volta', 'itens voltam')} para o estoque.</p>
          {p.pagamento.situacao === 'aprovado' && <p>O pagamento de {formatarMoeda(p.total)} fica marcado como devolvido. A devolução do dinheiro é feita por você, no meio de pagamento.</p>}
          <p>Um pedido cancelado não pode ser reaberto.</p>
        </Confirmar>
      )}
      <Impressao pedido={p} empresa={empresa.nome} />
    </div>
  )
}

function Trilho({ status, historico }: { status: StatusPedido; historico: Pedido['historico'] }) {
  const feitos = new Set(historico.map((h) => h.status))
  const passos: StatusPedido[] = status === 'Cancelado' ? [...STATUS_EM_ORDEM.filter((s) => feitos.has(s)), 'Cancelado'] : [...STATUS_EM_ORDEM]
  return (
    <ol className="trilho trilho--nomes">
      {passos.map((s) => {
        const Icone = ICONE_STATUS[s]
        return <li key={s} data-status={s} data-feito={feitos.has(s) || undefined} data-atual={s === status || undefined} aria-current={s === status ? 'step' : undefined}><span><Icone size={17} aria-hidden /></span>{NOME_STATUS[s]}</li>
      })}
    </ol>
  )
}
