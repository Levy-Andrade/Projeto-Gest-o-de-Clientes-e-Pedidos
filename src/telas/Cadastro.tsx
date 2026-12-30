import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { emailValido, senhaValida } from '../../compartilhado/regras.js'
import { Rodape } from '../aplicacao/Rodape'
import { useSessao } from '../aplicacao/sessao'
import { textoDoErro, useTitulo } from '../aplicacao/useDados'
import { Campo, MensagemErro, errosPorCampo, focarPrimeiroErro, type Erros } from '../pecas/Campo'
import { ErroServico, MODO_DEMO, type Empresa } from '../servicos'
import { CANAIS, EQUIPES, SEGMENTOS } from '../uteis/segmentos'
import { PreviaPainel } from './PreviaPainel'

const PASSOS = ['Sua empresa', 'Como você vende', 'Seu acesso']
const PASSO_DO_CAMPO: Record<string, number> = { 'empresa.nome': 0, 'empresa.segmento': 0, 'empresa.vendePor': 1, 'empresa.equipe': 1 }

export function Cadastro() {
  useTitulo('Criar a minha empresa')
  const { cadastrar } = useSessao()
  const [passo, setPasso] = useState(0)
  const [empresa, setEmpresa] = useState<Empresa>({ nome: '', segmento: 'moda', vendePor: ['loja'], equipe: 'so-eu' })
  const [pessoa, setPessoa] = useState({ nome: '', email: '', senha: '' })
  const [erros, setErros] = useState<Erros>({})
  const [geral, setGeral] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const forma = useRef<HTMLFormElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const primeira = useRef(true)
  const ramo = SEGMENTOS[empresa.segmento]

  useEffect(() => {
    if (primeira.current) { primeira.current = false; return }
    titulo.current?.focus()
  }, [passo])

  const mudarPessoa = (campo: keyof typeof pessoa, valor: string) => {
    setPessoa((p) => ({ ...p, [campo]: valor }))
    setErros((e) => ({ ...e, [campo]: '' }))
  }
  const conferir = (): Erros => {
    const e: Erros = {}
    if (passo === 0 && empresa.nome.trim().length < 2) e['empresa.nome'] = 'Escreva o nome da empresa.'
    if (passo === 1 && empresa.vendePor.length === 0) e['empresa.vendePor'] = 'Marque pelo menos uma opção.'
    if (passo === 2) {
      if (pessoa.nome.trim().length < 2) e.nome = 'Escreva seu nome.'
      if (!emailValido(pessoa.email)) e.email = 'Confira o e-mail. Exemplo: nome@exemplo.com'
      if (!senhaValida(pessoa.senha)) e.senha = 'Use 8 caracteres ou mais, com letra e número.'
    }
    return e
  }
  const enviar = async (ev: FormEvent) => {
    ev.preventDefault()
    setGeral('')
    const e = conferir()
    setErros(e)
    if (Object.keys(e).length) { focarPrimeiroErro(forma.current); return }
    if (passo < 2) { setPasso(passo + 1); return }
    setOcupado(true)
    try { await cadastrar({ ...pessoa, empresa }) } catch (falha) {
      setOcupado(false)
      if (falha instanceof ErroServico && falha.erros.length) {
        setErros(errosPorCampo(falha))
        const outro = falha.erros.map((x) => PASSO_DO_CAMPO[x.campo]).find((n) => n !== undefined)
        if (outro !== undefined) setPasso(outro)
        focarPrimeiroErro(forma.current)
      } else setGeral(textoDoErro(falha))
    }
  }

  return (
    <div className="cadastro">
      <div className="cadastro__lado">
        <main>
          <Link to="/entrar" className="elo linha"><ArrowLeft size={17} aria-hidden />Voltar para a entrada</Link>
          <ol className="cadastro__passos" aria-label="Passos do cadastro">
            {PASSOS.map((p, i) => <li key={p} aria-current={i === passo ? 'step' : undefined} data-feito={i < passo || undefined}><b>{i + 1}</b><span>{p}</span></li>)}
          </ol>
          <form ref={forma} className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
            <h1 ref={titulo} tabIndex={-1}>{PASSOS[passo]}</h1>
            {passo === 0 && <>
              <Campo rotulo="Nome da empresa" erro={erros['empresa.nome']}>{(l) => (
                <input {...l} className="entrada" autoComplete="organization" maxLength={60} value={empresa.nome} onChange={(e) => { setEmpresa({ ...empresa, nome: e.target.value }); setErros({}) }} />
              )}</Campo>
              <fieldset className="campo">
                <legend className="rotulo">O que ela vende</legend>
                <div className="opcoes opcoes--duas">
                  {Object.values(SEGMENTOS).map((s) => (
                    <label className="opcao" key={s.id}>
                      <input type="radio" name="segmento" checked={empresa.segmento === s.id} onChange={() => setEmpresa({ ...empresa, segmento: s.id })} />
                      <span><b>{s.nome}</b><small>{s.opcao1.nome} e {s.opcao2.nome.toLowerCase()}</small></span>
                    </label>
                  ))}
                </div>
                <p className="dica" aria-live="polite">{ramo.resumo}</p>
              </fieldset>
            </>}
            {passo === 1 && <>
              <fieldset className="campo">
                <legend className="rotulo">Por onde você vende</legend>
                <div className="opcoes">
                  {CANAIS.map((c) => (
                    <label className="opcao" key={c.id}>
                      <input
                        type="checkbox" checked={empresa.vendePor.includes(c.id)} aria-invalid={erros['empresa.vendePor'] ? true : undefined}
                        onChange={(e) => { setEmpresa({ ...empresa, vendePor: CANAIS.map((x) => x.id).filter((id) => (id === c.id ? e.target.checked : empresa.vendePor.includes(id))) }); setErros({}) }}
                      />
                      <span><b>{c.nome}</b><small>{c.dica}</small></span>
                    </label>
                  ))}
                </div>
                {erros['empresa.vendePor'] && <MensagemErro>{erros['empresa.vendePor']}</MensagemErro>}
              </fieldset>
              <fieldset className="campo">
                <legend className="rotulo">Quantas pessoas trabalham aí</legend>
                <div className="opcoes opcoes--duas">
                  {EQUIPES.map((q) => (
                    <label className="opcao" key={q.id}>
                      <input type="radio" name="equipe" checked={empresa.equipe === q.id} onChange={() => setEmpresa({ ...empresa, equipe: q.id })} />
                      <span><b>{q.nome}</b></span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </>}
            {passo === 2 && <>
              <Campo rotulo="Seu nome" erro={erros.nome}>{(l) => <input {...l} className="entrada" autoComplete="name" value={pessoa.nome} onChange={(e) => mudarPessoa('nome', e.target.value)} />}</Campo>
              <Campo rotulo="E-mail" erro={erros.email}>{(l) => <input {...l} className="entrada" type="email" inputMode="email" autoComplete="username" value={pessoa.email} onChange={(e) => mudarPessoa('email', e.target.value)} />}</Campo>
              <Campo rotulo="Senha" erro={erros.senha} dica="8 caracteres ou mais, com letra e número.">{(l) => <input {...l} className="entrada" type="password" autoComplete="new-password" value={pessoa.senha} onChange={(e) => mudarPessoa('senha', e.target.value)} />}</Campo>
              {MODO_DEMO && <p className="aviso pequeno"><span>Esta é uma demonstração: a conta existe só neste navegador. A senha não é guardada, só um código derivado dela. Mesmo assim, não use uma senha sua de verdade.</span></p>}
            </>}
            <div role="alert">{geral && <MensagemErro>{geral}</MensagemErro>}</div>
            <div className="linha">
              {passo > 0 && <button type="button" className="botao botao--grande" onClick={() => { setErros({}); setPasso(passo - 1) }}>Voltar</button>}
              <button className="botao botao--principal botao--grande" disabled={ocupado}>{passo < 2 ? <>Continuar<ArrowRight size={18} aria-hidden /></> : ocupado ? 'Criando a empresa' : 'Criar empresa'}</button>
            </div>
          </form>
        </main>
        <Rodape />
      </div>
      <aside className="cadastro__previa"><PreviaPainel empresa={empresa} dono={pessoa.nome} /></aside>
    </div>
  )
}
