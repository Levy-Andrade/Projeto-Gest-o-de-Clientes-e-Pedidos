import { LayoutGrid, Plus, Rows3, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useEmpresa } from '../aplicacao/sessao'
import { useAtraso, useDados, useTitulo } from '../aplicacao/useDados'
import { Esqueleto, Falha, Vazio } from '../pecas/Estados'
import { Foto } from '../pecas/Foto'
import { MiniGrade } from '../pecas/MiniGrade'
import { Paginacao } from '../pecas/Paginacao'
import { servicos, type FiltroProdutos, type OrdemProdutos, type Produto } from '../servicos'
import { formatarMoeda, plural } from '../uteis/formato'

const ORDENS: { id: OrdemProdutos; nome: string }[] = [
  { id: 'nome', nome: 'Nome, de A a Z' }, { id: 'estoque', nome: 'Menor estoque' }, { id: '-estoque', nome: 'Maior estoque' }, { id: 'preco', nome: 'Menor preço' }, { id: '-preco', nome: 'Maior preço' }, { id: '-criadoEm', nome: 'Mais novos' },
]
const total = (p: Produto) => p.variacoes.reduce((s, v) => s + v.estoque, 0)

export function Produtos() {
  useTitulo('Produtos')
  const { ramo } = useEmpresa()
  const [p, setP] = useSearchParams()
  const [texto, setTexto] = useState(p.get('busca') ?? '')
  const busca = useAtraso(texto.trim())
  const [pagina, setPagina] = useState(1)
  const categoria = p.get('categoria') ?? ''
  const baixo = p.get('estoque') === 'baixo'
  const ordem = ORDENS.find((o) => o.id === p.get('ordem'))?.id ?? 'nome'
  const lista = p.get('visao') === 'lista'
  const filtro: FiltroProdutos = { ordem, pagina, porPagina: 24, ...(busca ? { busca } : {}), ...(categoria ? { categoria } : {}), ...(baixo ? { estoque: 'baixo' as const } : {}) }
  const { dados, erro, carregando, recarregar } = useDados(`produtos:${JSON.stringify(filtro)}`, () => servicos.produtos.listar(filtro))
  const { dados: categorias } = useDados('categorias', async () => [...new Set((await servicos.produtos.listar({ porPagina: 200 })).itens.map((x) => x.categoria))])
  const mudar = (k: string, v: string) => { setPagina(1); setP((a) => { const n = new URLSearchParams(a); if (v) n.set(k, v); else n.delete(k); return n }, { replace: true }) }
  const todas = [...new Set([...ramo.categorias.filter((c) => categorias?.includes(c)), ...(categorias ?? [])])]
  const filtrando = !!(busca || categoria || baixo)

  return (
    <div className="tela">
      <header className="tela__topo"><h1>Produtos</h1><Link className="botao botao--principal" to="/produtos/novo"><Plus size={18} aria-hidden />Novo produto</Link></header>
      <div className="filtros" role="search" aria-label="Filtrar produtos">
        <label className="com-icone filtros__busca"><span className="so-leitor">Buscar por nome, categoria ou SKU</span><Search size={18} aria-hidden /><input className="entrada" type="search" placeholder="Nome, categoria ou SKU" value={texto} onChange={(e) => { setTexto(e.target.value); setPagina(1) }} /></label>
        <label className="inteira"><span className="so-leitor">Categoria</span><select className="entrada" value={categoria} onChange={(e) => mudar('categoria', e.target.value)}><option value="">Todas as categorias</option>{todas.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="inteira"><span className="so-leitor">Ordenar por</span><select className="entrada" value={ordem} onChange={(e) => mudar('ordem', e.target.value)}>{ORDENS.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
        <div className="fichas"><button type="button" aria-pressed={baixo} onClick={() => mudar('estoque', baixo ? '' : 'baixo')}>Estoque baixo</button></div>
        <div className="segmentado filtros__visao" role="group" aria-label="Ver como">
          <button type="button" aria-pressed={!lista} onClick={() => mudar('visao', '')}><LayoutGrid size={17} aria-hidden />Grade</button>
          <button type="button" aria-pressed={lista} onClick={() => mudar('visao', 'lista')}><Rows3 size={17} aria-hidden />Lista</button>
        </div>
      </div>
      {erro && <Falha erro={erro} tentar={recarregar} />}
      {!dados ? !erro && <Esqueleto alturas={[220, 220]} /> : dados.total === 0 ? (
        <div className="folha">{filtrando
          ? <Vazio titulo={baixo && !busca && !categoria ? 'Nada com estoque baixo' : 'Nenhum produto com estes filtros'} acao={<button type="button" className="botao" onClick={() => { setTexto(''); setP(lista ? { visao: 'lista' } : {}, { replace: true }) }}>Limpar filtros</button>}>{baixo ? 'Todas as combinações têm mais de 3 unidades.' : 'Tente parte do nome ou outra categoria.'}</Vazio>
          : <Vazio titulo="Ainda não há produtos" acao={<Link className="botao botao--principal" to="/produtos/novo">Cadastrar produto</Link>}>{`Comece pelo que mais vende. Você define ${ramo.opcao1.plural.toLowerCase()}, ${ramo.opcao2.plural.toLowerCase()} e o estoque de cada combinação.`}</Vazio>}</div>
      ) : (
        <div className="folha" aria-busy={carregando}>
          {lista ? (
            <table className="tabela tabela--fichas">
              <caption className="so-leitor">Produtos</caption>
              <thead><tr><th>Produto</th><th>Categoria</th><th>{ramo.opcao1.nome} e {ramo.opcao2.nome.toLowerCase()}</th><th className="numero">Estoque</th><th className="numero">Preço</th></tr></thead>
              <tbody>{dados.itens.map((x) => (
                <tr key={x.id}>
                  <td className="principal"><span className="linha linha--firme"><Foto src={x.cores[0]?.imagens[0]} largura={44} /><span><Link className="codigo" to={`/produtos/${x.id}`}>{x.nome}</Link>{!x.ativo && <><br /><span className="selo selo--neutro">Fora da loja</span></>}</span></span></td>
                  <td data-rotulo="Categoria">{x.categoria}</td><td data-rotulo="Combinações"><MiniGrade produto={x} /></td><td data-rotulo="Estoque" className="numero">{total(x)}</td><td data-rotulo="Preço" className="numero forte">{formatarMoeda(x.preco)}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : (
            <ul className="grade-produtos">
              {dados.itens.map((x) => (
                <li key={x.id} data-inativo={!x.ativo || undefined}><Link to={`/produtos/${x.id}`}>
                  <Foto src={x.cores[0]?.imagens[0]} largura="100%" />
                  <span className="grade-produtos__texto">
                    <b>{x.nome}</b><small>{x.categoria}{!x.ativo && <span className="selo selo--neutro">Fora da loja</span>}</small>
                    <span className="linha linha--entre"><span>{formatarMoeda(x.preco)}</span><small>{plural(total(x), 'unidade', 'unidades')}</small></span>
                    <MiniGrade produto={x} />
                  </span>
                </Link></li>
              ))}
            </ul>
          )}
          <Paginacao lista={dados} irPara={setPagina} />
        </div>
      )}
    </div>
  )
}
