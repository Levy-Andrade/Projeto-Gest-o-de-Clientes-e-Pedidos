import { ArrowLeft, Minus, Plus, Search, Trash2, UserPlus, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { FRETE_GRATIS_CENTAVOS, QUANTIDADE_MAXIMA_POR_ITEM, calcularTotais, cupomValido, faltaParaFreteGratis, normalizarCupom } from '../../compartilhado/regras.js'
import { useAvisos } from '../aplicacao/avisos'
import { useEmpresa } from '../aplicacao/sessao'
import { avisarMudanca, textoDoErro, useAtraso, useDados, useTitulo } from '../aplicacao/useDados'
import { useSaidaSegura } from '../aplicacao/useSaidaSegura'
import { Campo, MensagemErro } from '../pecas/Campo'
import { Falha } from '../pecas/Estados'
import { Foto } from '../pecas/Foto'
import { MiniGrade } from '../pecas/MiniGrade'
import { ErroServico, servicos, type Cliente, type FormaPagamento, type Produto, type Variacao } from '../servicos'
import { formatarMoeda, plural } from '../uteis/formato'
import { FormCliente } from './FormCliente'
import { Valores } from './PedidoAberto'

interface Linha { produto: Produto; variacao: Variacao; quantidade: number }
const FORMAS: { id: FormaPagamento; nome: string; dica: string }[] = [
  { id: 'pix', nome: 'Pix', dica: '5% de desconto' }, { id: 'cartao', nome: 'Cartão', dica: 'Sem desconto extra' }, { id: 'boleto', nome: 'Boleto', dica: 'Sem desconto extra' },
]
const limite = (v: Variacao) => Math.min(v.estoque, QUANTIDADE_MAXIMA_POR_ITEM)

export function NovoPedido() {
  useTitulo('Novo pedido')
  const ir = useNavigate()
  const avisar = useAvisos()
  const [p] = useSearchParams()
  const idInicial = Number(p.get('cliente')) || 0
  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [cupomTexto, setCupomTexto] = useState('')
  const [cupom, setCupom] = useState<string | null>(null)
  const [pagamento, setPagamento] = useState<FormaPagamento>('pix')
  const [pago, setPago] = useState(false)
  const [obs, setObs] = useState('')
  const [erros, setErros] = useState<{ cliente?: string; itens?: string; cupom?: string; geral?: string }>({})
  const [ocupado, setOcupado] = useState(false)
  const { liberar, pergunta } = useSaidaSegura(linhas.length > 0)

  useEffect(() => {
    if (!idInicial) return
    let vale = true
    servicos.clientes.abrir(idInicial).then((c) => { if (vale && c.ativo) setCliente((atual) => atual ?? c) }, () => { /* link antigo: a pessoa escolhe na lista */ })
    return () => { vale = false }
  }, [idInicial])

  const totais = calcularTotais({ itens: linhas.map((l) => ({ preco: l.produto.preco, quantidade: l.quantidade })), cupom, pagamento })
  const falta = faltaParaFreteGratis(totais.subtotal, totais.desconto)

  const adicionar = (produto: Produto, variacao: Variacao, quantidade: number) => {
    setErros((e) => ({ ...e, itens: undefined, geral: undefined }))
    setLinhas((ls) => {
      const ja = ls.find((l) => l.variacao.sku === variacao.sku)
      if (!ja) return [...ls, { produto, variacao, quantidade }]
      return ls.map((l) => (l === ja ? { ...l, quantidade: Math.min(limite(variacao), l.quantidade + quantidade) } : l))
    })
  }
  const mudarQuantidade = (sku: string, n: number) => setLinhas((ls) => ls.map((l) => (l.variacao.sku === sku ? { ...l, quantidade: Math.min(limite(l.variacao), Math.max(1, n)) } : l)))
  const aplicarCupom = () => {
    const c = normalizarCupom(cupomTexto)
    if (c === null) { setCupom(null); return true }
    if (!cupomValido(c)) { setCupom(null); setErros((e) => ({ ...e, cupom: 'Este cupom não existe.' })); return false }
    setCupom(c)
    setErros((e) => ({ ...e, cupom: undefined }))
    return true
  }

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault()
    const cupomCerto = aplicarCupom()
    const e = { ...(cliente ? {} : { cliente: 'Escolha para quem é o pedido.' }), ...(linhas.length ? {} : { itens: 'Adicione pelo menos um item.' }) }
    setErros((antes) => ({ cupom: antes.cupom, ...e }))
    if (!cliente || !linhas.length || !cupomCerto) {
      requestAnimationFrame(() => document.getElementById(!cliente ? 'secao-cliente' : !linhas.length ? 'secao-itens' : 'secao-pagamento')?.scrollIntoView({ block: 'start' }))
      return
    }
    setOcupado(true)
    try {
      const novo = await servicos.pedidos.criar({
        clienteId: cliente.id, itens: linhas.map((l) => ({ sku: l.variacao.sku, quantidade: l.quantidade })), cupom: normalizarCupom(cupomTexto), pagamento, observacoes: obs,
      })
      liberar()
      if (pago) {
        try { await servicos.pedidos.mudarStatus(novo.id, 'Pago') } catch (x) {
          avisar({ tipo: 'erro', texto: `O pedido foi criado, mas o pagamento não foi confirmado: ${textoDoErro(x)}` })
        }
      }
      avisarMudanca()
      avisar({ texto: `Pedido ${novo.codigo} criado.` })
      void ir(`/pedidos/${novo.id}`, { replace: true })
    } catch (x) {
      setErros({ geral: textoDoErro(x) })
      setOcupado(false)
      // Estoque pode ter mudado enquanto o pedido era montado: busca de novo e mostra o limite atual.
      if (x instanceof ErroServico && x.status === 409) {
        const atuais = await Promise.all(linhas.map((l) => servicos.produtos.abrir(l.produto.id).catch(() => null)))
        setLinhas((ls) => ls.map((l, i) => ({ ...l, variacao: atuais[i]?.variacoes.find((v) => v.sku === l.variacao.sku) ?? l.variacao })))
      }
    }
  }

  return (
    <div className="tela">
      <Link to="/pedidos" className="elo linha voltar"><ArrowLeft size={17} aria-hidden />Pedidos</Link>
      <h1>Novo pedido</h1>
      <form className="duas-colunas duas-colunas--resumo" onSubmit={(e) => void enviar(e)} noValidate>
        <div className="folha novo">
          <section id="secao-cliente" aria-labelledby="t-cliente">
            <h2 id="t-cliente">Para quem é</h2>
            <EscolherCliente cliente={cliente} aoEscolher={(c) => { setCliente(c); setErros((e) => ({ ...e, cliente: undefined })) }} />
            <div role="alert" className="campo">{erros.cliente && <MensagemErro>{erros.cliente}</MensagemErro>}</div>
          </section>
          <section id="secao-itens" aria-labelledby="t-itens">
            <h2 id="t-itens">O que vai levar</h2>
            {linhas.length > 0 && (
              <ul className="itens itens--novo">
                {linhas.map((l) => {
                  const cor = l.produto.cores.find((c) => c.id === l.variacao.cor)
                  const nome = `${l.produto.nome}, ${cor?.nome ?? ''}, ${l.variacao.tamanho}`
                  return (
                    <li key={l.variacao.sku}>
                      <Foto src={cor?.imagens[0]} largura={52} />
                      <div>
                        <b>{l.produto.nome}</b><small>{cor?.nome}, {l.variacao.tamanho}</small>
                        {l.quantidade > l.variacao.estoque && <MensagemErro>{l.variacao.estoque === 0 ? 'Acabou de sair do estoque. Remova o item.' : `Agora só há ${l.variacao.estoque}.`}</MensagemErro>}
                      </div>
                      <Quantidade rotulo={nome} valor={l.quantidade} maximo={limite(l.variacao)} aoMudar={(n) => mudarQuantidade(l.variacao.sku, n)} />
                      <b className="numero">{formatarMoeda(l.produto.preco * l.quantidade)}</b>
                      <button type="button" className="botao-icone" aria-label={`Remover ${nome}`} onClick={() => setLinhas((ls) => ls.filter((x) => x !== l))}><Trash2 size={18} aria-hidden /></button>
                    </li>
                  )
                })}
              </ul>
            )}
            <EscolherProduto noPedido={linhas} aoAdicionar={adicionar} />
            <div role="alert" className="campo">{erros.itens && <MensagemErro>{erros.itens}</MensagemErro>}</div>
          </section>
          <section id="secao-pagamento" aria-labelledby="t-pagamento">
            <h2 id="t-pagamento">Pagamento</h2>
            <div className="opcoes opcoes--tres" role="radiogroup" aria-labelledby="t-pagamento">
              {FORMAS.map((f) => (
                <label className="opcao" key={f.id}><input type="radio" name="pagamento" checked={pagamento === f.id} onChange={() => setPagamento(f.id)} /><span><b>{f.nome}</b><small>{f.dica}</small></span></label>
              ))}
            </div>
            <Campo rotulo="Cupom" opcional erro={erros.cupom} dica={cupom ? `${cupom} aplicado: 10% do subtotal.` : undefined}>{(l) => (
              <span className="com-botao">
                <input {...l} className="entrada" autoComplete="off" autoCapitalize="characters" value={cupomTexto} onChange={(e) => { setCupomTexto(e.target.value.toUpperCase()); setCupom(null); setErros((x) => ({ ...x, cupom: undefined })) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); aplicarCupom() } }} />
                <button type="button" className="botao" onClick={aplicarCupom}>Aplicar</button>
              </span>
            )}</Campo>
            <label className="marcar"><input type="checkbox" checked={pago} onChange={(e) => setPago(e.target.checked)} /><span>O pagamento já foi recebido</span></label>
            <Campo rotulo="Observações" opcional>{(l) => <textarea {...l} className="entrada" maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} />}</Campo>
          </section>
        </div>
        <aside className="folha bloco cantos resumo-pedido" aria-label="Resumo do pedido">
          <h2>Resumo</h2>
          <p className="texto-2">{cliente ? cliente.nome : 'Cliente não escolhido'}{linhas.length > 0 && <><br />{plural(linhas.reduce((s, l) => s + l.quantidade, 0), 'item', 'itens')}</>}</p>
          <div aria-live="polite">{linhas.length > 0 ? <Valores v={{ ...totais, cupom }} /> : <p className="texto-2">Os valores aparecem quando houver um item.</p>}</div>
          {linhas.length > 0 && <p className="pequeno texto-2">{falta > 0 ? `Faltam ${formatarMoeda(falta)} para o frete grátis.` : `Frete grátis a partir de ${formatarMoeda(FRETE_GRATIS_CENTAVOS / 100)}.`}</p>}
          <div role="alert">{erros.geral && <MensagemErro>{erros.geral}</MensagemErro>}</div>
          <button className="botao botao--principal botao--grande botao--largo" disabled={ocupado}>{ocupado ? 'Criando pedido' : 'Criar pedido'}</button>
        </aside>
      </form>
      {pergunta}
    </div>
  )
}

function Quantidade({ rotulo, valor, maximo, aoMudar }: { rotulo: string; valor: number; maximo: number; aoMudar: (n: number) => void }) {
  return (
    <span className="quantidade" role="group" aria-label={`Quantidade de ${rotulo}`}>
      <button type="button" className="botao-icone" aria-label="Menos um" disabled={valor <= 1} onClick={() => aoMudar(valor - 1)}><Minus size={17} aria-hidden /></button>
      <output aria-live="polite">{valor}</output>
      <button type="button" className="botao-icone" aria-label="Mais um" disabled={valor >= maximo} onClick={() => aoMudar(valor + 1)}><Plus size={17} aria-hidden /></button>
    </span>
  )
}

function EscolherCliente({ cliente, aoEscolher }: { cliente: Cliente | null; aoEscolher: (c: Cliente | null) => void }) {
  const [texto, setTexto] = useState('')
  const [criando, setCriando] = useState(false)
  const busca = useAtraso(texto.trim())
  const { dados, erro, recarregar } = useDados(`escolher-cliente:${busca}`, () => servicos.clientes.listar({ porPagina: 30, ordem: busca ? 'nome' : '-ultimoPedidoEm', ...(busca ? { busca } : {}) }))
  if (cliente) {
    return (
      <div className="escolhido"><span><b>{cliente.nome}</b><small className="quebra">{cliente.email || 'Sem e-mail'}{cliente.endereco ? `, ${cliente.endereco.cidade}` : ''}</small></span>
        <button type="button" className="botao botao--pequeno" onClick={() => aoEscolher(null)}>Trocar</button></div>
    )
  }
  const ativos = dados?.itens.filter((c) => c.ativo).slice(0, 5) ?? []
  return (
    <div className="pilha pilha--curta">
      <div className="com-botao">
        <label className="com-icone"><span className="so-leitor">Buscar cliente</span><Search size={18} aria-hidden /><input className="entrada" type="search" placeholder="Nome, e-mail ou telefone" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (ativos[0] && texto) aoEscolher(ativos[0]) } }} /></label>
        <button type="button" className="botao" onClick={() => setCriando(true)}><UserPlus size={17} aria-hidden />Novo cliente</button>
      </div>
      {erro && <Falha erro={erro} tentar={recarregar} />}
      {dados && (ativos.length > 0
        ? <ul className="lista-escolha">{ativos.map((c) => <li key={c.id}><button type="button" onClick={() => aoEscolher(c)}><b>{c.nome}</b><small className="elipse">{c.email || 'Sem e-mail'}</small></button></li>)}</ul>
        : <p className="texto-2">{busca ? `Ninguém encontrado com "${busca}".` : 'Ainda não há clientes. Cadastre o primeiro.'}</p>)}
      {criando && <FormCliente aoFechar={() => setCriando(false)} aoSalvar={(c) => { setCriando(false); aoEscolher(c) }} />}
    </div>
  )
}

function EscolherProduto({ noPedido, aoAdicionar }: { noPedido: Linha[]; aoAdicionar: (p: Produto, v: Variacao, n: number) => void }) {
  const { ramo } = useEmpresa()
  const [texto, setTexto] = useState('')
  const [aberto, setAberto] = useState<Produto | null>(null)
  const [cor, setCor] = useState('')
  const [tamanho, setTamanho] = useState('')
  const [n, setN] = useState(1)
  const [falta, setFalta] = useState('')
  const busca = useAtraso(texto.trim())
  const { dados, erro, recarregar } = useDados(`escolher-produto:${busca}`, () => servicos.produtos.listar({ porPagina: 60, ...(busca ? { busca } : {}) }))

  const abrir = (p: Produto) => {
    setAberto(p)
    setCor(p.cores.length === 1 ? (p.cores[0]?.id ?? '') : '')
    setTamanho(p.tamanhos.length === 1 ? (p.tamanhos[0] ?? '') : '')
    setN(1)
    setFalta('')
  }
  if (aberto) {
    const variacao = aberto.variacoes.find((v) => v.cor === cor && v.tamanho === tamanho)
    const usado = noPedido.find((l) => l.variacao.sku === variacao?.sku)?.quantidade ?? 0
    const livre = variacao ? limite(variacao) - usado : 0
    const nomeCor = aberto.cores.find((c) => c.id === cor)
    const somar = () => {
      if (!variacao) { setFalta(`Escolha ${ramo.opcao1.nome.toLowerCase()} e ${ramo.opcao2.nome.toLowerCase()}.`); return }
      if (livre < 1) { setFalta(usado ? 'Tudo o que há em estoque já está no pedido.' : 'Esta combinação está em falta.'); return }
      aoAdicionar(aberto, variacao, Math.min(n, livre))
      setAberto(null)
    }
    return (
      <div className="montar">
        <Foto src={(nomeCor ?? aberto.cores[0])?.imagens[0]} largura={112} alt={aberto.nome} />
        <div className="pilha">
          <div className="linha linha--entre linha--firme"><span><b>{aberto.nome}</b><br />{formatarMoeda(aberto.preco)}</span><button type="button" className="botao-icone" aria-label="Escolher outro produto" onClick={() => setAberto(null)}><X size={19} aria-hidden /></button></div>
          <fieldset className="campo"><legend className="rotulo">{ramo.opcao1.nome}</legend><div className="casas">
            {aberto.cores.map((c) => <label key={c.id} className="casa"><input type="radio" name="novo-cor" checked={cor === c.id} onChange={() => { setCor(c.id); setFalta(''); setN(1) }} /><span>{ramo.temTom && <i className="amostra" style={{ background: c.hex }} />}{c.nome}</span></label>)}
          </div></fieldset>
          <fieldset className="campo"><legend className="rotulo">{ramo.opcao2.nome}</legend><div className="casas">
            {aberto.tamanhos.map((t) => {
              const v = aberto.variacoes.find((x) => x.cor === cor && x.tamanho === t)
              const acabou = cor !== '' && (v?.estoque ?? 0) === 0
              return <label key={t} className="casa" data-falta={acabou || undefined}><input type="radio" name="novo-tamanho" checked={tamanho === t} disabled={acabou} onChange={() => { setTamanho(t); setFalta(''); setN(1) }} /><span>{t}{cor && <small>{acabou ? 'em falta' : `${v?.estoque} un.`}</small>}</span></label>
            })}
          </div></fieldset>
          <div className="linha">
            <Quantidade rotulo={aberto.nome} valor={n} maximo={Math.max(1, livre)} aoMudar={setN} />
            <button type="button" className="botao botao--principal" onClick={somar}>Adicionar ao pedido</button>
          </div>
          {variacao && livre > 0 && n >= livre && <p className="pequeno texto-2">{variacao.estoque < QUANTIDADE_MAXIMA_POR_ITEM ? `Só há ${variacao.estoque} em estoque.` : `O limite é de ${QUANTIDADE_MAXIMA_POR_ITEM} por item.`}</p>}
          <div role="alert">{falta && <MensagemErro>{falta}</MensagemErro>}</div>
        </div>
      </div>
    )
  }
  const ativos = dados?.itens.filter((p) => p.ativo) ?? []
  return (
    <div className="pilha pilha--curta">
      <label className="com-icone"><span className="so-leitor">Buscar produto</span><Search size={18} aria-hidden /><input className="entrada" type="search" placeholder="Nome, categoria ou SKU" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (ativos[0] && texto) abrir(ativos[0]) } }} /></label>
      {erro && <Falha erro={erro} tentar={recarregar} />}
      {dados && (ativos.length > 0 ? (
        <ul className="lista-produtos">
          {ativos.map((p) => <li key={p.id}><button type="button" onClick={() => abrir(p)}><Foto src={p.cores[0]?.imagens[0]} largura={44} /><span><b>{p.nome}</b><small>{formatarMoeda(p.preco)}</small></span><MiniGrade produto={p} /></button></li>)}
        </ul>
      ) : <p className="texto-2">{busca ? `Nenhum produto à venda com "${busca}".` : <>Ainda não há produtos à venda. <Link className="elo" to="/produtos/novo">Cadastrar produto</Link></>}</p>)}
    </div>
  )
}
