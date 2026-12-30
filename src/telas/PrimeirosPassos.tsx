import { Check } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAvisos } from '../aplicacao/avisos'
import { useEmpresa } from '../aplicacao/sessao'
import { avisarMudanca, textoDoErro } from '../aplicacao/useDados'
import { MODO_DEMO, servicos } from '../servicos'

export function PrimeirosPassos({ produtos, clientes }: { produtos: number; clientes: number }) {
  const { empresa, ramo, administrador } = useEmpresa()
  const avisar = useAvisos()
  const [ocupado, setOcupado] = useState(false)
  const passos = [
    { feito: produtos > 0, nome: 'Cadastre um produto', texto: `Nome, preço e as opções de ${ramo.opcao1.nome.toLowerCase()} e ${ramo.opcao2.nome.toLowerCase()}, com o estoque de cada combinação.`, para: '/produtos/novo', botao: 'Cadastrar produto' },
    { feito: clientes > 0, nome: 'Cadastre um cliente', texto: 'Nome, e-mail e telefone bastam. O endereço pode vir depois.', para: '/clientes?novo=1', botao: 'Cadastrar cliente' },
    { feito: false, nome: 'Registre o primeiro pedido', texto: 'O painel calcula desconto e frete e baixa o estoque sozinho.', para: '/pedidos/novo', botao: 'Registrar pedido' },
  ]
  const atual = passos.findIndex((p) => !p.feito)
  const carregar = async () => {
    setOcupado(true)
    try {
      await servicos.carregarExemplos()
      avisarMudanca()
      avisar({ texto: 'Dados de exemplo carregados.' })
    } catch (e) { avisar({ tipo: 'erro', texto: textoDoErro(e) }); setOcupado(false) }
  }
  return (
    <div className="tela tela--media">
      <header className="pilha pilha--curta">
        <h1>{empresa.nome} está pronta para começar</h1>
        <p className="texto-2">Três passos e o painel passa a mostrar suas vendas.</p>
      </header>
      <ol className="passos folha">
        {passos.map((p, i) => (
          <li key={p.nome} data-feito={p.feito || undefined} data-atual={i === atual || undefined}>
            <span className="passos__n">{p.feito ? <Check size={18} aria-label="Feito" /> : i + 1}</span>
            <div><h2>{p.nome}</h2><p className="texto-2">{p.texto}</p></div>
            {!p.feito && <Link to={p.para} className={`botao${i === atual ? ' botao--principal' : ''}`}>{p.botao}</Link>}
          </li>
        ))}
      </ol>
      {MODO_DEMO && administrador && empresa.segmento === 'moda' && produtos === 0 && clientes === 0 && (
        <p className="texto-2">Prefere ver tudo cheio antes? <button type="button" className="elo" disabled={ocupado} onClick={() => void carregar()}>Carregar dados de exemplo</button></p>
      )}
    </div>
  )
}
