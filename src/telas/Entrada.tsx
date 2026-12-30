import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Rodape } from '../aplicacao/Rodape'
import { useSessao } from '../aplicacao/sessao'
import { textoDoErro, useTitulo } from '../aplicacao/useDados'
import { Campo, MensagemErro } from '../pecas/Campo'
import { CodigoBarras } from '../pecas/CodigoBarras'
import { Foto } from '../pecas/Foto'
import { ICONE_STATUS, NOME_STATUS } from '../pecas/Selos'
import { CONTA_DEMO, MODO_DEMO, type StatusPedido } from '../servicos'

const PASSOS: StatusPedido[] = ['Pendente', 'Pago', 'Separacao', 'Enviado', 'Entregue']

/** Um pedido andando do pagamento à entrega: mostra o que o sistema faz sem precisar explicar. */
function EtiquetaViva() {
  const [passo, setPasso] = useState(1)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => { if (!document.hidden) setPasso((p) => (p + 1) % PASSOS.length) }, 2200)
    return () => clearInterval(t)
  }, [])
  const atual = PASSOS[passo] ?? 'Pago'
  return (
    <div className="etiqueta-viva" role="img" aria-label="Exemplo de pedido passando por pagamento, separação, envio e entrega">
      <div className="etiqueta cantos" aria-hidden>
        <div className="etiqueta__furo" />
        <div className="linha linha--entre"><b>Núcleo</b><span>NC-7K4PXM</span></div>
        <div className="etiqueta__itens">
          <Foto src="/produtos/camiseta-essencial-roxo-1.webp" largura={92} />
          <Foto src="/produtos/oversized-gravidade-areia-1.webp" largura={92} />
        </div>
        <dl>
          <div><dt>Para</dt><dd>Marina Alves, São Paulo</dd></div>
          <div><dt>Leva</dt><dd>1 Essencial roxo M, 1 Gravidade areia G</dd></div>
        </dl>
        <CodigoBarras texto="NC-7K4PXM" />
      </div>
      <ol className="trilho" aria-hidden>
        {PASSOS.map((s, i) => {
          const Icone = ICONE_STATUS[s]
          return <li key={s} data-feito={i <= passo || undefined} data-atual={i === passo || undefined}><span><Icone size={17} /></span></li>
        })}
      </ol>
      <p className="etiqueta-viva__status" aria-hidden key={atual}>{NOME_STATUS[atual]}</p>
    </div>
  )
}

export function Entrada() {
  useTitulo('Entrar')
  const { entrar } = useSessao()
  const motivo = (useLocation().state as { motivo?: string } | null)?.motivo
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [ver, setVer] = useState(false)
  const [ocupado, setOcupado] = useState<'conta' | 'demo' | null>(null)
  const [erro, setErro] = useState('')
  const campoSenha = useRef<HTMLInputElement>(null)

  const abrir = async (qual: 'conta' | 'demo', e: string, s: string) => {
    setErro('')
    setOcupado(qual)
    try { await entrar(e, s) } catch (falha) {
      setErro(textoDoErro(falha))
      setOcupado(null)
      if (qual === 'conta') campoSenha.current?.focus()
    }
  }
  const enviar = (ev: FormEvent) => {
    ev.preventDefault()
    if (!email.trim() || !senha) { setErro('Preencha o e-mail e a senha.'); return }
    void abrir('conta', email, senha)
  }

  return (
    <div className="entrada-tela">
      <header className="entrada-tela__cena">
        <h1>Pedidos, clientes e estoque da sua loja no mesmo painel.</h1>
        <EtiquetaViva />
      </header>
      <div className="entrada-tela__lado">
        <main className="entrada-tela__forma">
          {motivo && <p className="aviso" role="status">{motivo}</p>}
          <section className="pilha">
            <div className="pilha pilha--curta">
              <h2>Conheça com dados de exemplo</h2>
              <p className="texto-2">Abra o painel da Núcleo, uma loja de camisetas fictícia. Não precisa de cadastro.</p>
            </div>
            <button type="button" className="botao botao--principal botao--grande" disabled={ocupado !== null} onClick={() => void abrir('demo', CONTA_DEMO.email, CONTA_DEMO.senha)}>
              {ocupado === 'demo' ? 'Abrindo a loja Núcleo' : 'Ver com a loja Núcleo'}<ArrowRight size={19} aria-hidden />
            </button>
          </section>
          <form className="formulario" onSubmit={enviar} noValidate>
            <h2>Entrar</h2>
            <Campo rotulo="E-mail">{(l) => <input {...l} className="entrada" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Campo>
            <Campo rotulo="Senha">{(l) => (
              <span className="com-icone com-icone--fim">
                <input {...l} ref={campoSenha} className="entrada" type={ver ? 'text' : 'password'} autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
                <button type="button" className="botao-icone" aria-label={ver ? 'Esconder senha' : 'Mostrar senha'} onClick={() => setVer(!ver)}>{ver ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}</button>
              </span>
            )}</Campo>
            <div role="alert" className="campo">{erro && <MensagemErro>{erro}</MensagemErro>}</div>
            <button className="botao botao--largo" disabled={ocupado !== null}>{ocupado === 'conta' ? 'Entrando' : 'Entrar'}</button>
          </form>
          <p className="texto-2">Ainda não tem conta? <Link className="elo" to="/criar-empresa">Criar a minha empresa</Link></p>
          {MODO_DEMO && <p className="pequeno texto-3">Nesta demonstração, tudo o que você cadastrar fica só neste navegador.</p>}
        </main>
        <Rodape />
      </div>
    </div>
  )
}
