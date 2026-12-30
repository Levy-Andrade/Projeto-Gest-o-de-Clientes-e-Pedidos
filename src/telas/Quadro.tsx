import { Store } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { ROTULO_PAGAMENTO, STATUS_EM_ORDEM, podeMudarStatus } from '../../compartilhado/regras.js'
import { useDados } from '../aplicacao/useDados'
import { useStatus } from '../aplicacao/useStatus'
import { Esqueleto, Falha, Vazio } from '../pecas/Estados'
import { Foto } from '../pecas/Foto'
import { ICONE_STATUS, NOME_STATUS } from '../pecas/Selos'
import { servicos, type FiltroPedidos, type Pedido } from '../servicos'
import { formatarMoeda, formatarRecente, plural } from '../uteis/formato'
import { BotaoAvancar } from './Pedidos'

const POR_COLUNA = 20

/** Uma coluna por etapa. Arrastar é atalho: o botão de cada cartão faz o mesmo. */
export function Quadro({ filtro, filtrando, aoLimpar }: { filtro: FiltroPedidos; filtrando: boolean; aoLimpar: () => void }) {
  const { avancar, mudar, ocupado } = useStatus()
  const [arrastado, setArrastado] = useState<Pedido | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const { dados, erro, carregando, recarregar } = useDados(`quadro:${JSON.stringify(filtro)}`, () =>
    Promise.all(STATUS_EM_ORDEM.map((s) => servicos.pedidos.listar({ ...filtro, status: [s], porPagina: s === 'Entregue' ? 8 : POR_COLUNA }))))

  if (erro && !dados) return <Falha erro={erro} tentar={recarregar} />
  if (!dados) return <Esqueleto alturas={[420]} />
  if (dados.every((d) => d.total === 0)) {
    return <div className="folha">{filtrando
      ? <Vazio titulo="Nenhum pedido com estes filtros" acao={<button type="button" className="botao" onClick={aoLimpar}>Limpar filtros</button>}>Tente outro período ou confira o código.</Vazio>
      : <Vazio titulo="Ainda não há pedidos" acao={<Link className="botao botao--principal" to="/pedidos/novo">Registrar pedido</Link>}>Eles aparecem aqui assim que alguém comprar ou você registrar uma venda.</Vazio>}</div>
  }
  return (
    // O quadro rola de lado em telas estreitas, então recebe foco para rolar pelo teclado.
    <div className="quadro" aria-busy={carregando} role="region" aria-label="Quadro de pedidos" tabIndex={0}>
      {STATUS_EM_ORDEM.map((status, n) => {
        const lista = dados[n]
        const Icone = ICONE_STATUS[status]
        const aceita = arrastado !== null && podeMudarStatus(arrastado.status, status)
        return (
          <section
            key={status} className="coluna" data-status={status} aria-label={`${NOME_STATUS[status]}: ${plural(lista?.total ?? 0, 'pedido', 'pedidos')}`}
            data-aceita={aceita || undefined} data-sobre={(aceita && sobre === status) || undefined} data-fora={(arrastado && !aceita && arrastado.status !== status) || undefined}
            onDragOver={(e) => { if (aceita) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setSobre(status) } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null) }}
            onDrop={(e) => { e.preventDefault(); if (arrastado && aceita) void mudar(arrastado, status); setArrastado(null); setSobre(null) }}
          >
            <h2><Icone size={17} aria-hidden />{NOME_STATUS[status]}<span>{lista?.total ?? 0}</span></h2>
            <ul>
              {lista?.itens.map((p) => (
                <li
                  key={p.id} className="cartao" draggable={status !== 'Entregue'} data-arrastado={arrastado?.id === p.id || undefined}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.codigo); setArrastado(p) }}
                  onDragEnd={() => { setArrastado(null); setSobre(null) }}
                >
                  <Link to={`/pedidos/${p.id}`} className="cartao__corpo" draggable={false}>
                    <span className="linha linha--entre"><b>{p.codigo}</b><span className="pequeno texto-3">{formatarRecente(p.criadoEm).replace(/\/\d{4}$/, '')}</span></span>
                    <span className="elipse">{p.cliente.nome}</span>
                    <span className="cartao__fotos">
                      {p.itens.slice(0, 3).map((i) => <Foto key={i.sku} src={i.imagem} largura={38} />)}
                      {p.itens.length > 3 && <small>mais {p.itens.length - 3}</small>}
                    </span>
                  </Link>
                  <div className="cartao__pe">
                    <span><b>{formatarMoeda(p.total)}</b><small>{ROTULO_PAGAMENTO[p.pagamento.forma]}{p.origem === 'loja' && <><Store size={14} aria-hidden /><span className="so-leitor">, da loja</span></>}</small></span>
                    <BotaoAvancar pedido={p} ocupado={ocupado === p.id} avancar={avancar} />
                  </div>
                </li>
              ))}
              {lista?.total === 0 && <li className="coluna__vazia">Nenhum pedido aqui</li>}
            </ul>
            {lista && lista.total > lista.itens.length && <Link className="elo pequeno coluna__mais" to={`/pedidos?visao=tabela&status=${status}`}>Ver os {lista.total}</Link>}
          </section>
        )
      })}
    </div>
  )
}
