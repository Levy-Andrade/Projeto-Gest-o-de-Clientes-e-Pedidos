import { Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAvisos } from '../aplicacao/avisos'
import { useAtraso, useDados, useTitulo } from '../aplicacao/useDados'
import { Esqueleto, Falha, Vazio } from '../pecas/Estados'
import { Paginacao } from '../pecas/Paginacao'
import { servicos, type OrdemClientes } from '../servicos'
import { formatarData, formatarMoeda } from '../uteis/formato'
import { FormCliente } from './FormCliente'

const ORDENS: { id: OrdemClientes; nome: string }[] = [
  { id: 'nome', nome: 'Nome, de A a Z' }, { id: '-totalGasto', nome: 'Quem mais comprou' }, { id: '-ultimoPedidoEm', nome: 'Compra mais recente' }, { id: '-criadoEm', nome: 'Cadastro mais novo' },
]

export function Clientes() {
  useTitulo('Clientes')
  const [p, setP] = useSearchParams()
  const ir = useNavigate()
  const avisar = useAvisos()
  const [texto, setTexto] = useState(p.get('busca') ?? '')
  const busca = useAtraso(texto.trim())
  const [pagina, setPagina] = useState(1)
  const ordem = ORDENS.find((o) => o.id === p.get('ordem'))?.id ?? 'nome'
  const criando = p.get('novo') === '1'
  const filtro = { ordem, pagina, porPagina: 15, ...(busca ? { busca } : {}) }
  const { dados, erro, carregando, recarregar } = useDados(`clientes:${JSON.stringify(filtro)}`, () => servicos.clientes.listar(filtro))
  const mudar = (k: string, v: string) => setP((a) => { const n = new URLSearchParams(a); if (v) n.set(k, v); else n.delete(k); return n }, { replace: true })

  return (
    <div className="tela">
      <header className="tela__topo"><h1>Clientes</h1><button type="button" className="botao botao--principal" onClick={() => mudar('novo', '1')}><Plus size={18} aria-hidden />Novo cliente</button></header>
      <div className="filtros" role="search" aria-label="Filtrar clientes">
        <label className="com-icone filtros__busca"><span className="so-leitor">Buscar por nome, e-mail, telefone ou cidade</span><Search size={18} aria-hidden /><input className="entrada" type="search" placeholder="Nome, e-mail, telefone ou cidade" value={texto} onChange={(e) => { setTexto(e.target.value); setPagina(1) }} /></label>
        <label><span className="so-leitor">Ordenar por</span><select className="entrada" value={ordem} onChange={(e) => { mudar('ordem', e.target.value); setPagina(1) }}>{ORDENS.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
      </div>
      {erro && <Falha erro={erro} tentar={recarregar} />}
      {!dados ? !erro && <div className="folha bloco"><Esqueleto /></div> : dados.total === 0 ? (
        <div className="folha">{busca
          ? <Vazio titulo={`Ninguém encontrado com "${busca}"`} acao={<button type="button" className="botao" onClick={() => setTexto('')}>Limpar busca</button>}>Confira a escrita ou tente parte do nome.</Vazio>
          : <Vazio titulo="Ainda não há clientes" acao={<button type="button" className="botao botao--principal" onClick={() => mudar('novo', '1')}>Cadastrar cliente</button>}>Quem comprar pela loja aparece aqui sozinho.</Vazio>}</div>
      ) : (
        <div className="folha" aria-busy={carregando}>
          <table className="tabela tabela--fichas">
            <caption className="so-leitor">Clientes</caption>
            <thead><tr><th>Cliente</th><th>Cidade</th><th className="numero">Pedidos</th><th>Última compra</th><th className="numero">Total gasto</th></tr></thead>
            <tbody>
              {dados.itens.map((c) => (
                <tr key={c.id} className="clicavel" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) void ir(`/clientes/${c.id}`) }}>
                  <td className="principal"><span className="nome-cliente"><Link className="codigo" to={`/clientes/${c.id}`}>{c.nome}</Link>{!c.ativo && <span className="selo selo--neutro">Desativado</span>}<small className="quebra">{c.email || 'Sem e-mail'}</small></span></td>
                  <td data-rotulo="Cidade">{c.endereco ? `${c.endereco.cidade}, ${c.endereco.uf}` : 'Sem endereço'}</td>
                  <td data-rotulo="Pedidos" className="numero">{c.totalPedidos}</td>
                  <td data-rotulo="Última compra">{c.ultimoPedidoEm ? formatarData(c.ultimoPedidoEm) : 'Nenhuma'}</td>
                  <td data-rotulo="Total gasto" className="numero forte">{formatarMoeda(c.totalGasto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao lista={dados} irPara={setPagina} />
        </div>
      )}
      {criando && <FormCliente aoFechar={() => mudar('novo', '')} aoSalvar={(c) => { avisar({ texto: `${c.nome} entrou na lista de clientes.` }); void ir(`/clientes/${c.id}`, { replace: true }) }} />}
    </div>
  )
}
