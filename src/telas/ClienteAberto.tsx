import { ArrowLeft, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAvisos } from '../aplicacao/avisos'
import { useEmpresa } from '../aplicacao/sessao'
import { avisarMudanca, textoDoErro, useDados, useTitulo } from '../aplicacao/useDados'
import { Confirmar } from '../pecas/Dialogo'
import { Esqueleto, Falha } from '../pecas/Estados'
import { SeloStatus } from '../pecas/Selos'
import { servicos, type Cliente } from '../servicos'
import { formatarData, formatarMoeda, formatarRecente, plural } from '../uteis/formato'
import { FormCliente } from './FormCliente'
import { linhasDoEndereco } from './PedidoAberto'

const entradaDe = (c: Cliente, ativo: boolean) => ({ nome: c.nome, email: c.email, telefone: c.telefone, endereco: c.endereco, observacoes: c.observacoes, ativo })

export function ClienteAberto() {
  const n = Number(useParams().id)
  const ir = useNavigate()
  const avisar = useAvisos()
  const { administrador } = useEmpresa()
  const [editando, setEditando] = useState(false)
  const [tirando, setTirando] = useState(false)
  const { dados: c, erro, recarregar } = useDados(`cliente:${n}`, () => servicos.clientes.abrir(n))
  useTitulo(c?.nome ?? 'Cliente')

  const voltar = <Link to="/clientes" className="elo linha voltar"><ArrowLeft size={17} aria-hidden />Clientes</Link>
  if (erro && !c) return <div className="tela">{voltar}<Falha erro={erro} tentar={recarregar} voltar={{ para: '/clientes', rotulo: 'Ver todos os clientes' }} /></div>
  if (!c || c.id !== n) return <div className="tela">{voltar}<Esqueleto alturas={[60, 120, 300]} /></div>

  const reativar = async () => {
    try {
      await servicos.clientes.salvar(c.id, entradaDe(c, true))
      avisarMudanca()
      avisar({ texto: `${c.nome} está ativo de novo.` })
    } catch (e) { avisar({ tipo: 'erro', texto: textoDoErro(e) }) }
  }
  const tirar = async () => {
    try {
      const { situacao } = await servicos.clientes.excluir(c.id)
      setTirando(false)
      if (situacao === 'excluido') {
        await ir('/clientes', { replace: true })
        avisar({ texto: `${c.nome} foi excluído.` })
      } else avisar({ texto: `${c.nome} foi desativado.`, acao: { rotulo: 'Desfazer', fazer: () => void reativar() } })
      avisarMudanca()
    } catch (e) { setTirando(false); avisar({ tipo: 'erro', texto: textoDoErro(e) }) }
  }
  const endereco = linhasDoEndereco(c.endereco)
  const temPedidos = c.totalPedidos > 0
  return (
    <div className="tela">
      {voltar}
      <header className="tela__topo">
        <div className="pilha pilha--curta"><h1 className="linha">{c.nome}{!c.ativo && <span className="selo selo--neutro">Desativado</span>}</h1><p className="texto-2">Cliente desde {formatarData(c.criadoEm)}</p></div>
        <div className="linha">
          <button type="button" className="botao" onClick={() => setEditando(true)}><Pencil size={16} aria-hidden />Editar</button>
          {c.ativo ? <Link className="botao botao--principal" to={`/pedidos/novo?cliente=${c.id}`}><Plus size={18} aria-hidden />Novo pedido</Link> : <button type="button" className="botao botao--principal" onClick={() => void reativar()}>Reativar cliente</button>}
        </div>
      </header>
      <dl className="folha tira">
        <div><dt>Total gasto</dt><dd>{formatarMoeda(c.totalGasto)}</dd></div>
        <div><dt>Pedidos</dt><dd>{c.totalPedidos}</dd></div>
        <div><dt>Última compra</dt><dd>{c.ultimoPedidoEm ? formatarData(c.ultimoPedidoEm) : 'Nenhuma'}</dd></div>
      </dl>
      <div className="duas-colunas">
        <section className="folha" aria-labelledby="compras">
          <div className="bloco bloco--curto"><h2 id="compras">Compras</h2></div>
          {c.pedidos.length === 0 ? <p className="bloco texto-2">Nenhuma compra ainda.</p> : (
            <table className="tabela tabela--fichas">
              <thead><tr><th>Pedido</th><th>Data</th><th>Itens</th><th>Situação</th><th className="numero">Total</th></tr></thead>
              <tbody>{c.pedidos.map((p) => (
                <tr key={p.id}><td className="principal"><Link className="codigo" to={`/pedidos/${p.id}`}>{p.codigo}</Link></td><td data-rotulo="Data">{formatarRecente(p.criadoEm)}</td><td data-rotulo="Itens">{plural(p.itens.reduce((s, i) => s + i.quantidade, 0), 'item', 'itens')}</td><td data-rotulo="Situação"><SeloStatus status={p.status} /></td><td data-rotulo="Total" className="numero">{formatarMoeda(p.total)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </section>
        <div className="pilha">
          <section className="folha bloco pilha pilha--curta" aria-labelledby="contato">
            <h2 id="contato">Contato</h2>
            {c.email ? <p><a className="quebra" href={`mailto:${c.email}`}>{c.email}</a></p> : <p className="texto-3">Sem e-mail</p>}
            <p>{c.telefone || <span className="texto-3">Sem telefone</span>}</p>
            {endereco.length > 0 ? <address>{endereco.map((l) => <span key={l}>{l}</span>)}</address> : <p className="texto-3">Sem endereço</p>}
          </section>
          <section className="folha bloco pilha pilha--curta" aria-labelledby="obs"><h2 id="obs">Observações</h2><p className="quebra texto-2">{c.observacoes || 'Nada anotado. Use Editar para escrever algo que a equipe precisa saber.'}</p></section>
          {administrador && c.ativo && <button type="button" className="botao botao--perigo botao--curto" onClick={() => setTirando(true)}>{temPedidos ? 'Desativar cliente' : 'Excluir cliente'}</button>}
        </div>
      </div>
      {editando && <FormCliente cliente={c} aoFechar={() => setEditando(false)} aoSalvar={() => { setEditando(false); avisar({ texto: 'Cadastro do cliente salvo.' }) }} />}
      {tirando && (
        <Confirmar titulo={temPedidos ? `Desativar ${c.nome}?` : `Excluir ${c.nome}?`} confirmar={temPedidos ? 'Desativar cliente' : 'Excluir cliente'} perigo aoFechar={() => setTirando(false)} aoConfirmar={() => void tirar()}>
          <p>{temPedidos ? 'O histórico de compras continua guardado. Só não será possível criar novos pedidos para este cliente até reativar.' : 'Este cliente não tem pedidos, então o cadastro será apagado de vez.'}</p>
        </Confirmar>
      )}
    </div>
  )
}
