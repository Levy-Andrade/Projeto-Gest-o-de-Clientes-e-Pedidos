import { Plus, X } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { HEX_PADRAO, gerarSlug } from '../../compartilhado/regras.js'
import { useAvisos } from '../aplicacao/avisos'
import { useEmpresa } from '../aplicacao/sessao'
import { avisarMudanca, textoDoErro, useDados } from '../aplicacao/useDados'
import { useSaidaSegura } from '../aplicacao/useSaidaSegura'
import { Campo, MensagemErro, errosPorCampo, focarPrimeiroErro, type Erros } from '../pecas/Campo'
import { Foto } from '../pecas/Foto'
import { ErroServico, servicos, type Cor, type Produto } from '../servicos'
import { lerValor, plural, valorParaCampo } from '../uteis/formato'
import { novaOpcao } from '../uteis/segmentos'
import { sugerirSku } from '../uteis/sku'

// Nomes comuns já vêm com uma cor parecida; o resto começa em cinza e a pessoa ajusta.
const TONS: Record<string, string> = {
  preto: '#17161a', branco: '#f2f0ee', roxo: '#5b21b6', azul: '#1f4fb8', verde: '#2c7a4b', vermelho: '#b3202f', amarelo: '#e8b923', laranja: '#e0702a', rosa: '#e58aa8', rosado: '#d98a94',
  cinza: '#8a8a90', grafite: '#3d3c44', areia: '#cdbfa6', bege: '#d8c9ae', marrom: '#6b4630', vinho: '#6e1f3a', coral: '#e8694f', lilas: '#b79bff',
}
interface Dado { sku: string; estoque: string }
const chave = (cor: string, tamanho: string) => `${cor}|${tamanho}`

export function FormProduto({ produto }: { produto?: Produto }) {
  const { ramo } = useEmpresa()
  const ir = useNavigate()
  const avisar = useAvisos()
  const [d, setD] = useState({
    nome: produto?.nome ?? '', categoria: produto?.categoria ?? '', preco: produto ? valorParaCampo(produto.preco) : '', precoAntigo: produto?.precoAntigo ? valorParaCampo(produto.precoAntigo) : '',
    descricao: produto?.descricao ?? '', composicao: produto?.composicao ?? '', modelagem: produto?.modelagem ?? '',
  })
  const [cores, setCores] = useState<Cor[]>(produto?.cores ?? [])
  const [tamanhos, setTamanhos] = useState<string[]>(produto?.tamanhos ?? [])
  const [dados, setDados] = useState<Record<string, Partial<Dado>>>({})
  const [erros, setErros] = useState<Erros>({})
  const [geral, setGeral] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [mexeu, setMexeu] = useState(false)
  const forma = useRef<HTMLFormElement>(null)
  const idCategorias = useId()
  const { liberar, pergunta } = useSaidaSegura(mexeu)
  const { dados: usadosAntes } = useDados('skus', async () => (await servicos.produtos.listar({ porPagina: 200 })).itens.filter((p) => p.id !== produto?.id).flatMap((p) => p.variacoes.map((v) => v.sku)))

  const mudar = (campo: keyof typeof d, valor: string) => { setMexeu(true); setD((x) => ({ ...x, [campo]: valor })); setErros((e) => ({ ...e, [campo]: '' })) }

  // Uma linha por combinação. O SKU sugerido acompanha o nome até a pessoa escrever o dela.
  const usados = new Set(usadosAntes ?? [])
  for (const v of produto?.variacoes ?? []) usados.add(v.sku)
  const linhas = cores.flatMap((c) => tamanhos.map((t) => {
    const atual = produto?.variacoes.find((v) => v.cor === c.id && v.tamanho === t)
    const k = chave(c.id, t)
    const sku = atual?.sku ?? dados[k]?.sku ?? sugerirSku(d.nome, c.nome, t, usados)
    if (!atual) usados.add(sku)
    return { k, cor: c, tamanho: t, atual, sku, estoque: dados[k]?.estoque ?? '0' }
  }))
  const perdidas = (produto?.variacoes ?? []).filter((v) => !linhas.some((l) => l.atual?.sku === v.sku))

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault()
    setGeral('')
    const preco = lerValor(d.preco)
    const antigo = d.precoAntigo.trim() ? lerValor(d.precoAntigo) : null
    const e: Erros = {}
    if (d.nome.trim().length < 2) e.nome = 'Escreva o nome do produto.'
    if (!d.categoria.trim()) e.categoria = 'Escolha ou escreva uma categoria.'
    if (preco === null || preco <= 0) e.preco = 'Escreva um valor maior que zero. Exemplo: 89,90'
    if (d.precoAntigo.trim() && (antigo === null || (preco !== null && antigo <= preco))) e.precoAntigo = 'O preço antigo precisa ser maior que o atual.'
    if (!cores.length) e.cores = `Adicione pelo menos ${ramo.opcao1.genero === 'a' ? 'uma' : 'um'} ${ramo.opcao1.nome.toLowerCase()}.`
    if (!tamanhos.length) e.tamanhos = `Adicione pelo menos ${ramo.opcao2.genero === 'a' ? 'uma' : 'um'} ${ramo.opcao2.nome.toLowerCase()}.`
    setErros(e)
    if (Object.keys(e).length || preco === null) { focarPrimeiroErro(forma.current); return }
    setOcupado(true)
    try {
      // O estoque atual é lido de novo na hora de salvar: uma venda feita enquanto a tela estava aberta não pode ser desfeita.
      const agora = produto ? await servicos.produtos.abrir(produto.id) : null
      const entrada = {
        ...d, preco, precoAntigo: antigo, selo: produto?.selo ?? null, ativo: produto?.ativo ?? true, cores, tamanhos,
        variacoes: linhas.map((l) => ({ sku: l.sku, cor: l.cor.id, tamanho: l.tamanho, estoque: agora?.variacoes.find((v) => v.sku === l.atual?.sku)?.estoque ?? (Number(l.estoque) || 0) })),
      }
      const salvo = produto ? await servicos.produtos.salvar(produto.id, entrada) : await servicos.produtos.criar(entrada)
      liberar()
      avisarMudanca()
      avisar({ texto: produto ? `${salvo.nome}: alterações salvas.` : `${salvo.nome} cadastrado.` })
      void ir(`/produtos/${salvo.id}`, { replace: true })
    } catch (falha) {
      setOcupado(false)
      if (falha instanceof ErroServico && falha.erros.length) { setErros(errosPorCampo(falha)); setGeral(falha.message); focarPrimeiroErro(forma.current) } else setGeral(textoDoErro(falha))
    }
  }

  return (
    <form ref={forma} className="folha novo" onSubmit={(e) => void enviar(e)} noValidate>
      <section>
        <h2>Dados do produto</h2>
        <Campo rotulo="Nome" erro={erros.nome}>{(l) => <input {...l} className="entrada" maxLength={80} value={d.nome} onChange={(e) => mudar('nome', e.target.value)} />}</Campo>
        <div className="duas">
          <Campo rotulo="Categoria" erro={erros.categoria} dica="Escolha uma sugestão ou escreva outra.">{(l) => <input {...l} className="entrada" list={idCategorias} maxLength={40} value={d.categoria} onChange={(e) => mudar('categoria', e.target.value)} />}</Campo>
          <datalist id={idCategorias}>{ramo.categorias.map((c) => <option key={c} value={c} />)}</datalist>
          <Campo rotulo="Preço" erro={erros.preco}>{(l) => <span className="com-prefixo"><i>R$</i><input {...l} className="entrada" inputMode="decimal" value={d.preco} onChange={(e) => mudar('preco', e.target.value)} /></span>}</Campo>
          <Campo rotulo="Preço antigo" opcional erro={erros.precoAntigo}>{(l) => <span className="com-prefixo"><i>R$</i><input {...l} className="entrada" inputMode="decimal" value={d.precoAntigo} onChange={(e) => mudar('precoAntigo', e.target.value)} /></span>}</Campo>
        </div>
        <Campo rotulo="Descrição" opcional>{(l) => <textarea {...l} className="entrada" maxLength={600} value={d.descricao} onChange={(e) => mudar('descricao', e.target.value)} />}</Campo>
        <div className="duas">
          <Campo rotulo={ramo.rotuloComposicao} opcional>{(l) => <input {...l} className="entrada" maxLength={120} value={d.composicao} onChange={(e) => mudar('composicao', e.target.value)} />}</Campo>
          <Campo rotulo={ramo.rotuloModelagem} opcional>{(l) => <input {...l} className="entrada" maxLength={120} value={d.modelagem} onChange={(e) => mudar('modelagem', e.target.value)} />}</Campo>
        </div>
      </section>

      <section>
        <h2>{ramo.opcao1.plural} e {ramo.opcao2.plural.toLowerCase()}</h2>
        <div className="par">
        <Lista
          titulo={ramo.opcao1.plural} nova={novaOpcao(ramo.opcao1)} exemplos={ramo.opcao1.exemplos} erro={erros.cores} itens={cores.map((c) => c.nome)}
          aoAdicionar={(nome) => {
            const id = gerarSlug(nome)
            if (!id || cores.some((c) => c.id === id)) return false
            setMexeu(true)
            setErros((e) => ({ ...e, cores: '' }))
            setCores((x) => [...x, { id, nome, hex: TONS[id] ?? HEX_PADRAO, imagens: [] }])
            return true
          }}
          aoTirar={(i) => { setMexeu(true); setCores((x) => x.filter((_, n) => n !== i)) }}
          frente={(i) => {
            const c = cores[i]
            if (!c) return null
            if (c.imagens[0]) return <Foto src={c.imagens[0]} largura={26} />
            return ramo.temTom && <input type="color" className="tom" aria-label={`Tom de ${c.nome}`} value={c.hex} onChange={(e) => { setMexeu(true); setCores((x) => x.map((y) => (y.id === c.id ? { ...y, hex: e.target.value } : y))) }} />
          }}
        />
        <Lista
          titulo={ramo.opcao2.plural} nova={novaOpcao(ramo.opcao2)} exemplos={ramo.opcao2.exemplos} erro={erros.tamanhos} itens={tamanhos}
          aoAdicionar={(nome) => { if (tamanhos.some((t) => t.toLowerCase() === nome.toLowerCase())) return false; setMexeu(true); setErros((e) => ({ ...e, tamanhos: '' })); setTamanhos((x) => [...x, nome]); return true }}
          aoTirar={(i) => { setMexeu(true); setTamanhos((x) => x.filter((_, n) => n !== i)) }}
        />
        </div>
      </section>

      {linhas.length > 0 && (
        <section>
          <h2>{plural(linhas.length, 'combinação', 'combinações')}</h2>
          <table className="tabela tabela--fichas combinacoes">
            <thead><tr><th>{ramo.opcao1.nome} e {ramo.opcao2.nome.toLowerCase()}</th><th>SKU</th><th>{produto ? 'Estoque' : 'Estoque inicial'}</th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.k}>
                  <td className="principal">{l.cor.nome}, {l.tamanho}</td>
                  <td data-rotulo="SKU">{l.atual ? l.sku : <input className="entrada entrada--pequena" aria-label={`SKU de ${l.cor.nome}, ${l.tamanho}`} maxLength={40} value={l.sku} onChange={(e) => { setMexeu(true); setDados((x) => ({ ...x, [l.k]: { ...x[l.k], sku: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') } })) }} />}</td>
                  <td data-rotulo="Estoque">{l.atual ? l.atual.estoque : <input className="entrada entrada--pequena" aria-label={`Estoque inicial de ${l.cor.nome}, ${l.tamanho}`} inputMode="numeric" maxLength={5} value={l.estoque} onFocus={(e) => e.target.select()} onChange={(e) => { setMexeu(true); setDados((x) => ({ ...x, [l.k]: { ...x[l.k], estoque: e.target.value.replace(/\D/g, '') } })) }} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {produto && <p className="pequeno texto-3">O estoque do que já existe é alterado na página do produto.</p>}
        </section>
      )}
      <section>
        {perdidas.length > 0 && <p className="aviso aviso--atencao" role="status"><span>Ao salvar, {plural(perdidas.length, 'combinação sai', 'combinações saem')} do catálogo, com {plural(perdidas.reduce((s, v) => s + v.estoque, 0), 'unidade', 'unidades')} em estoque.</span></p>}
        {erros.variacoes && <MensagemErro>{erros.variacoes}</MensagemErro>}
        <div role="alert">{geral && <MensagemErro>{geral}</MensagemErro>}</div>
        <div className="linha">
          <button className="botao botao--principal botao--grande" disabled={ocupado}>{produto ? 'Salvar alterações' : 'Cadastrar produto'}</button>
          <button type="button" className="botao botao--grande" onClick={() => void ir(produto ? `/produtos/${produto.id}` : '/produtos')}>Voltar</button>
        </div>
      </section>
      {pergunta}
    </form>
  )
}

function Lista({ titulo, nova, exemplos, itens, erro, aoAdicionar, aoTirar, frente }: {
  titulo: string; nova: string; exemplos: string[]; itens: string[]; erro: string | undefined
  aoAdicionar: (nome: string) => boolean; aoTirar: (i: number) => void; frente?: (i: number) => React.ReactNode
}) {
  const [texto, setTexto] = useState('')
  const [repetido, setRepetido] = useState(false)
  // "P, M, G" de uma vez vira três opções.
  const adicionar = (bruto: string) => {
    const nomes = bruto.split(',').map((x) => x.trim().slice(0, 30)).filter(Boolean)
    if (!nomes.length) return
    const entraram = nomes.map(aoAdicionar)
    setRepetido(entraram.includes(false))
    setTexto('')
  }
  const faltam = exemplos.filter((e) => !itens.some((i) => i.toLowerCase() === e.toLowerCase()))
  return (
    <div className="opcoes-produto">
      {itens.length > 0 && (
        <ul aria-label={titulo}>
          {itens.map((nome, i) => <li key={nome}>{frente?.(i)}<span>{nome}</span><button type="button" className="botao-icone botao-icone--mini" aria-label={`Tirar ${nome}`} onClick={() => aoTirar(i)}><X size={16} aria-hidden /></button></li>)}
        </ul>
      )}
      <Campo rotulo={nova} erro={erro || (repetido ? 'Já existe uma opção com este nome.' : undefined)}>{(l) => (
        <span className="com-botao">
          <input {...l} className="entrada" value={texto} onChange={(e) => { setTexto(e.target.value); setRepetido(false) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(texto) } }} />
          <button type="button" className="botao" onClick={() => adicionar(texto)}><Plus size={17} aria-hidden />Adicionar</button>
        </span>
      )}</Campo>
      {faltam.length > 0 && <p className="linha pequeno texto-2">Sugestões: {faltam.map((e) => <button type="button" key={e} className="elo" onClick={() => adicionar(e)}>{e}</button>)}{faltam.length > 1 && <button type="button" className="elo" onClick={() => adicionar(faltam.join(','))}>Adicionar todas</button>}</p>}
    </div>
  )
}
