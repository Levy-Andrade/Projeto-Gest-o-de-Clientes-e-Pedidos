import { ArrowLeft, ExternalLink, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAvisos } from '../aplicacao/avisos'
import { useEmpresa } from '../aplicacao/sessao'
import { avisarMudanca, textoDoErro, useDados, useTitulo } from '../aplicacao/useDados'
import { Confirmar } from '../pecas/Dialogo'
import { Esqueleto, Falha } from '../pecas/Estados'
import { Foto } from '../pecas/Foto'
import { URL_LOJA, ehContaDaNucleo, servicos, type Produto, type ProdutoEntrada, type Variacao } from '../servicos'
import { formatarMoeda, plural } from '../uteis/formato'
import { FormProduto } from './FormProduto'

export function ProdutoNovo() {
  useTitulo('Novo produto')
  return <div className="tela"><Voltar /><h1>Novo produto</h1><FormProduto /></div>
}
const Voltar = () => <Link to="/produtos" className="elo linha voltar"><ArrowLeft size={17} aria-hidden />Produtos</Link>
const entradaDe = (p: Produto, ativo: boolean): ProdutoEntrada => {
  const { id: _i, slug: _s, ...resto } = p
  return { ...resto, ativo }
}

export function ProdutoAberto() {
  const n = Number(useParams().id)
  const [busca, setBusca] = useSearchParams()
  const editando = busca.get('editar') === '1'
  const ir = useNavigate()
  const avisar = useAvisos()
  const { ramo, administrador, usuario } = useEmpresa()
  const [foto, setFoto] = useState('')
  const [tirando, setTirando] = useState(false)
  const { dados: p, erro, recarregar } = useDados(`produto:${n}`, () => servicos.produtos.abrir(n))
  useTitulo(p?.nome ?? 'Produto')

  if (erro && !p) return <div className="tela"><Voltar /><Falha erro={erro} tentar={recarregar} voltar={{ para: '/produtos', rotulo: 'Ver todos os produtos' }} /></div>
  if (!p || p.id !== n) return <div className="tela"><Voltar /><Esqueleto alturas={[60, 420]} /></div>
  if (editando) return <div className="tela"><Voltar /><h1>Editar {p.nome}</h1><FormProduto produto={p} /></div>

  const ativar = async (ativo: boolean) => {
    try {
      const atual = await servicos.produtos.abrir(p.id)
      await servicos.produtos.salvar(p.id, entradaDe(atual, ativo))
      avisarMudanca()
      avisar({ texto: ativo ? `${p.nome} está à venda.` : `${p.nome} saiu da loja.`, ...(ativo ? {} : { acao: { rotulo: 'Desfazer', fazer: () => void ativar(true) } }) })
    } catch (e) { avisar({ tipo: 'erro', texto: textoDoErro(e) }) }
  }
  const excluir = async () => {
    try {
      const { situacao } = await servicos.produtos.excluir(p.id)
      setTirando(false)
      if (situacao === 'excluido') { await ir('/produtos', { replace: true }); avisar({ texto: `${p.nome} foi excluído.` }) }
      else avisar({ texto: `${p.nome} já foi vendido, então saiu da loja em vez de ser excluído.`, acao: { rotulo: 'Desfazer', fazer: () => void ativar(true) } })
      avisarMudanca()
    } catch (e) { setTirando(false); avisar({ tipo: 'erro', texto: textoDoErro(e) }) }
  }

  const fotos = p.cores.flatMap((c) => c.imagens.map((src) => ({ src, alt: `${p.nome}, ${c.nome}, ${src.includes('-corpo.') ? 'no corpo' : src.includes('-2.') ? 'costas' : 'frente'}` })))
  const principal = fotos.find((f) => f.src === foto) ?? fotos[0]
  const total = p.variacoes.reduce((s, v) => s + v.estoque, 0)
  return (
    <div className="tela">
      <Voltar />
      <header className="tela__topo">
        <div className="pilha pilha--curta">
          <h1 className="linha">{p.nome}<span className={`selo ${p.ativo ? 'selo--roxo' : 'selo--neutro'}`}>{p.ativo ? 'À venda' : 'Fora da loja'}</span></h1>
          <p className="texto-2">{p.categoria}, {formatarMoeda(p.preco)}{p.precoAntigo !== null && <> <s>{formatarMoeda(p.precoAntigo)}</s></>}</p>
        </div>
        <div className="linha">
          {URL_LOJA && p.ativo && ehContaDaNucleo(usuario) && <a className="botao" href={URL_LOJA} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden />Abrir a loja</a>}
          <button type="button" className="botao botao--principal" onClick={() => setBusca({ editar: '1' })}><Pencil size={16} aria-hidden />Editar produto</button>
        </div>
      </header>
      <div className="produto">
        <div className="produto__fotos">
          <Foto src={principal?.src} alt={principal?.alt ?? p.nome} largura="100%" />
          {fotos.length > 1 && <ul>{fotos.map((f) => <li key={f.src}><button type="button" aria-label={f.alt} aria-pressed={f.src === principal?.src} onClick={() => setFoto(f.src)}><Foto src={f.src} largura={54} /></button></li>)}</ul>}
        </div>
        <div className="pilha">
          <section className="folha bloco" aria-labelledby="estoque">
            <div className="bloco__topo"><h2 id="estoque">Estoque por {ramo.opcao1.nome.toLowerCase()} e {ramo.opcao2.nome.toLowerCase()}</h2><span className="texto-2">{plural(total, 'unidade', 'unidades')}</span></div>
            <GradeEstoque produto={p} />
            <p className="pequeno texto-3">Escreva a nova quantidade e aperte Enter. Em 3 ou menos, o item entra em estoque baixo.</p>
          </section>
          <section className="folha bloco pilha pilha--curta">
            <h2>Sobre o produto</h2>
            <p className="quebra">{p.descricao || <span className="texto-3">Sem descrição</span>}</p>
            <dl className="ficha"><div><dt>{ramo.rotuloComposicao}</dt><dd>{p.composicao || 'Não informado'}</dd></div><div><dt>{ramo.rotuloModelagem}</dt><dd>{p.modelagem || 'Não informado'}</dd></div></dl>
          </section>
          <div className="linha">
            <button type="button" className="botao" onClick={() => void ativar(!p.ativo)}>{p.ativo ? 'Tirar da loja' : 'Colocar à venda'}</button>
            {administrador && p.ativo && <button type="button" className="botao botao--perigo" onClick={() => setTirando(true)}>Excluir produto</button>}
          </div>
        </div>
      </div>
      {tirando && (
        <Confirmar titulo={`Excluir ${p.nome}?`} confirmar="Excluir produto" perigo aoFechar={() => setTirando(false)} aoConfirmar={() => void excluir()}>
          <p>O cadastro e o estoque são apagados de vez. Se o produto já foi vendido, ele só sai da loja, para os pedidos antigos continuarem completos.</p>
        </Confirmar>
      )}
    </div>
  )
}

function GradeEstoque({ produto: p }: { produto: Produto }) {
  const { ramo } = useEmpresa()
  return (
    <div className="tabela-rolo">
      <table className="estoque">
        <thead><tr><th>{ramo.opcao1.nome}</th>{p.tamanhos.map((t) => <th key={t}>{t}</th>)}</tr></thead>
        <tbody>
          {p.cores.map((c) => (
            <tr key={c.id}>
              <th scope="row"><span>{ramo.temTom && <span className="amostra" style={{ background: c.hex }} />}{c.nome}</span></th>
              {p.tamanhos.map((t) => {
                const v = p.variacoes.find((x) => x.cor === c.id && x.tamanho === t)
                return <td key={t}>{v ? <CasaEstoque key={`${v.sku}:${v.estoque}`} variacao={v} nome={`${p.nome}, ${c.nome}, ${t}`} /> : <span className="texto-3">não há</span>}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CasaEstoque({ variacao: v, nome }: { variacao: Variacao; nome: string }) {
  const avisar = useAvisos()
  const [texto, setTexto] = useState(String(v.estoque))
  const gravar = async (n: number, desfazer: boolean) => {
    try {
      await servicos.produtos.mudarEstoque(v.sku, n)
      avisarMudanca()
      if (desfazer) avisar({ texto: `${nome}: ${plural(n, 'unidade', 'unidades')}.`, acao: { rotulo: 'Desfazer', fazer: () => void gravar(v.estoque, false) } })
    } catch (e) { setTexto(String(v.estoque)); avisar({ tipo: 'erro', texto: textoDoErro(e) }) }
  }
  const confirmar = () => {
    if (texto === '') { setTexto(String(v.estoque)); return }
    const n = Number(texto)
    if (n !== v.estoque) void gravar(n, true)
  }
  return (
    <input
      className="estoque__casa" inputMode="numeric" aria-label={`Estoque de ${nome}`} title={`SKU ${v.sku}`} value={texto} maxLength={5}
      data-nivel={v.estoque === 0 ? 'zero' : v.estoque <= 3 ? 'baixo' : undefined}
      onChange={(e) => setTexto(e.target.value.replace(/\D/g, ''))} onFocus={(e) => e.target.select()} onBlur={confirmar}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTexto(String(v.estoque)) }}
    />
  )
}
