import { ExternalLink } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useAvisos } from '../aplicacao/avisos'
import { useEmpresa, useSessao } from '../aplicacao/sessao'
import { avisarMudanca, textoDoErro, useDados, useTitulo } from '../aplicacao/useDados'
import { Campo, MensagemErro, errosPorCampo, focarPrimeiroErro, type Erros } from '../pecas/Campo'
import { Confirmar } from '../pecas/Dialogo'
import { Esqueleto, Falha } from '../pecas/Estados'
import { ErroServico, MODO_DEMO, URL_LOJA, ehContaDaNucleo, servicos } from '../servicos'
import { CANAIS, EQUIPES, SEGMENTOS } from '../uteis/segmentos'
import { BotaoSimular } from './Painel'

export function Configuracoes() {
  useTitulo('Configurações')
  const { usuario, empresa, administrador } = useEmpresa()
  const nucleo = ehContaDaNucleo(usuario)
  return (
    <div className="tela tela--media">
      <h1>Configurações</h1>
      <div className="folha ajustes">
        <section aria-labelledby="a-empresa">
          <div><h2 id="a-empresa">Dados da empresa</h2><p className="texto-2">O ramo muda os nomes usados no cadastro de produtos.</p></div>
          <DadosDaEmpresa key={JSON.stringify(empresa)} />
        </section>
        <section aria-labelledby="a-loja">
          <div><h2 id="a-loja">Loja conectada</h2><p className="texto-2">De onde vêm os pedidos e como o pagamento é tratado.</p></div>
          {nucleo ? <LojaConectada /> : <p className="texto-2">Nenhuma loja virtual conectada a esta empresa. Registre as vendas em Novo pedido.</p>}
        </section>
        <section aria-labelledby="a-equipe">
          <div><h2 id="a-equipe">Equipe</h2><p className="texto-2">Operador cuida de pedidos, clientes e estoque. Só administrador exclui cadastros e muda os dados da empresa.</p></div>
          <Equipe />
        </section>
        {MODO_DEMO && administrador && (nucleo || empresa.segmento === 'moda') && (
          <section aria-labelledby="a-exemplo">
            <div><h2 id="a-exemplo">Dados de exemplo</h2><p className="texto-2">Tudo fica guardado só neste navegador.</p></div>
            <Restaurar nucleo={nucleo} />
          </section>
        )}
      </div>
    </div>
  )
}

function DadosDaEmpresa() {
  const { empresa, administrador } = useEmpresa()
  const { trocarEmpresa } = useSessao()
  const avisar = useAvisos()
  const [d, setD] = useState(empresa)
  const [erros, setErros] = useState<Erros>({})
  const [ocupado, setOcupado] = useState(false)
  const forma = useRef<HTMLFormElement>(null)
  const igual = JSON.stringify(d) === JSON.stringify(empresa)
  const ramo = SEGMENTOS[d.segmento]
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    try {
      const salva = await servicos.salvarEmpresa(d)
      avisar({ texto: 'Dados da empresa salvos.' })
      trocarEmpresa(salva)
    } catch (x) {
      if (x instanceof ErroServico && x.erros.length) { setErros(errosPorCampo(x)); focarPrimeiroErro(forma.current) } else avisar({ tipo: 'erro', texto: textoDoErro(x) })
    } finally { setOcupado(false) }
  }
  return (
    <form ref={forma} className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
      {!administrador && <p className="texto-2">Seu perfil é Operador, então estes dados são só para leitura.</p>}
      <fieldset className="formulario" disabled={!administrador}>
        <Campo rotulo="Nome da empresa" erro={erros.nome}>{(l) => <input {...l} className="entrada" maxLength={60} value={d.nome} onChange={(e) => { setD({ ...d, nome: e.target.value }); setErros({}) }} />}</Campo>
        <div className="duas">
          <Campo rotulo="Ramo" dica={`Produtos com ${ramo.opcao1.nome.toLowerCase()} e ${ramo.opcao2.nome.toLowerCase()}.`}>{(l) => <select {...l} className="entrada" value={d.segmento} onChange={(e) => { const s = Object.values(SEGMENTOS).find((x) => x.id === e.target.value); if (s) setD({ ...d, segmento: s.id }) }}>{Object.values(SEGMENTOS).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select>}</Campo>
          <Campo rotulo="Tamanho da equipe">{(l) => <select {...l} className="entrada" value={d.equipe} onChange={(e) => { const q = EQUIPES.find((x) => x.id === e.target.value); if (q) setD({ ...d, equipe: q.id }) }}>{EQUIPES.map((q) => <option key={q.id} value={q.id}>{q.nome}</option>)}</select>}</Campo>
        </div>
        <fieldset className="campo">
          <legend className="rotulo">Por onde vende</legend>
          {CANAIS.map((c) => <label className="marcar" key={c.id}><input type="checkbox" checked={d.vendePor.includes(c.id)} onChange={(e) => { setErros({}); setD({ ...d, vendePor: CANAIS.map((x) => x.id).filter((id) => (id === c.id ? e.target.checked : d.vendePor.includes(id))) }) }} /><span>{c.nome}</span></label>)}
          {erros.vendePor && <MensagemErro>{erros.vendePor}</MensagemErro>}
        </fieldset>
        {administrador && <div><button className="botao botao--principal" disabled={ocupado || igual}>Salvar alterações</button></div>}
      </fieldset>
    </form>
  )
}

function LojaConectada() {
  return (
    <div className="pilha">
      <dl className="ficha">
        <div><dt>Loja</dt><dd>{URL_LOJA ? <a className="elo linha linha--colada" href={URL_LOJA} target="_blank" rel="noopener"><span className="quebra">{URL_LOJA.replace(/^https?:\/\//, '')}</span><ExternalLink size={15} aria-hidden /></a> : 'O endereço da loja não foi configurado neste site'}</dd></div>
        <div><dt>Como o pedido chega</dt><dd>{MODO_DEMO ? 'Ao fechar a compra, a loja mostra "Ver este pedido no painel". O link traz o pedido para cá, e os valores são calculados de novo pelo catálogo do painel.' : 'A loja e o painel usam o mesmo servidor. O pedido aparece aqui assim que a compra é feita.'}</dd></div>
        <div><dt>Pagamento</dt><dd><span className="selo selo--alerta">Demonstração</span> {MODO_DEMO ? 'Nenhum valor é cobrado.' : 'Nenhum valor é cobrado enquanto o servidor não tiver a chave do Mercado Pago.'}</dd></div>
      </dl>
      <div><BotaoSimular /></div>
    </div>
  )
}

function Equipe() {
  const { usuario } = useEmpresa()
  const { dados, erro, recarregar } = useDados('equipe', () => servicos.equipe())
  if (erro) return <Falha erro={erro} tentar={recarregar} />
  if (!dados) return <Esqueleto alturas={[44, 44]} />
  return <ul className="equipe">{dados.map((u) => <li key={u.id}><span><b>{u.nome}{u.id === usuario.id && ' (você)'}</b><small className="quebra">{u.email}</small></span><span className="selo selo--neutro">{u.perfil}</span></li>)}</ul>
}

function Restaurar({ nucleo }: { nucleo: boolean }) {
  const [perguntando, setPerguntando] = useState(false)
  const avisar = useAvisos()
  const ir = useNavigate()
  const nome = nucleo ? 'Restaurar dados de exemplo' : 'Carregar dados de exemplo'
  const fazer = async () => {
    try {
      await servicos.carregarExemplos()
      avisarMudanca()
      void ir('/')
      avisar({ texto: 'Dados de exemplo no lugar.' })
    } catch (e) { avisar({ tipo: 'erro', texto: textoDoErro(e) }) } finally { setPerguntando(false) }
  }
  return (
    <div>
      <button type="button" className="botao" onClick={() => setPerguntando(true)}>{nome}</button>
      {perguntando && (
        <Confirmar titulo={`${nome}?`} confirmar={nome} perigo aoFechar={() => setPerguntando(false)} aoConfirmar={() => void fazer()}>
          <p>Os produtos, clientes e pedidos desta empresa são trocados pelos de exemplo. O que você cadastrou neles some e não dá para desfazer.</p>
        </Confirmar>
      )}
    </div>
  )
}
