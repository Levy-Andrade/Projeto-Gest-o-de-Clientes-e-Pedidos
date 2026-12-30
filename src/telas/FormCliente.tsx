import { useRef, useState, type FormEvent } from 'react'
import { UFS, emailValido, formatarCep, formatarTelefone, telefoneValido } from '../../compartilhado/regras.js'
import { avisarMudanca, textoDoErro } from '../aplicacao/useDados'
import { Campo, MensagemErro, errosPorCampo, focarPrimeiroErro, type Erros } from '../pecas/Campo'
import { Dialogo } from '../pecas/Dialogo'
import { ErroServico, servicos, type Cliente, type Endereco } from '../servicos'

const EM_BRANCO: Endereco = { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' }

export function FormCliente({ cliente, aoFechar, aoSalvar }: { cliente?: Cliente; aoFechar: () => void; aoSalvar: (c: Cliente) => void }) {
  const [d, setD] = useState({ nome: cliente?.nome ?? '', email: cliente?.email ?? '', telefone: cliente?.telefone ?? '', observacoes: cliente?.observacoes ?? '' })
  const [end, setEnd] = useState<Endereco>({ ...EM_BRANCO, ...cliente?.endereco })
  const [erros, setErros] = useState<Erros>({})
  const [geral, setGeral] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const forma = useRef<HTMLFormElement>(null)
  const semContato = cliente !== undefined && cliente.email === ''

  const mudar = (campo: keyof typeof d, valor: string) => { setD((x) => ({ ...x, [campo]: valor })); setErros((e) => ({ ...e, [campo]: '' })) }
  const mudarEnd = (campo: keyof Endereco, valor: string) => { setEnd((x) => ({ ...x, [campo]: valor })); setErros((e) => ({ ...e, [`endereco.${campo}`]: '' })) }

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault()
    setGeral('')
    const e: Erros = {}
    if (d.nome.trim().length < 2) e.nome = 'Escreva o nome do cliente.'
    if (!(semContato && !d.email.trim()) && !emailValido(d.email)) e.email = 'Confira o e-mail. Exemplo: nome@exemplo.com'
    if (!(semContato && !d.telefone.trim()) && !telefoneValido(d.telefone)) e.telefone = 'Escreva o DDD e o número. Exemplo: (11) 90000-0000'
    setErros(e)
    if (Object.keys(e).length) { focarPrimeiroErro(forma.current); return }
    setOcupado(true)
    // Endereço é tudo ou nada: em branco vira "sem endereço"; pela metade, o serviço aponta o que falta.
    const temEndereco = Object.values(end).some((v) => v?.trim())
    const dados = { ...d, endereco: temEndereco ? end : null }
    try {
      const salvo = cliente ? await servicos.clientes.salvar(cliente.id, { ...dados, ativo: cliente.ativo }) : await servicos.clientes.criar(dados)
      avisarMudanca()
      aoSalvar(salvo)
    } catch (falha) {
      setOcupado(false)
      if (falha instanceof ErroServico && falha.erros.length) { setErros(errosPorCampo(falha)); focarPrimeiroErro(forma.current) } else setGeral(textoDoErro(falha))
    }
  }
  const campoEnd = (campo: Exclude<keyof Endereco, 'uf'>, rotulo: string, extra: { opcional?: boolean; modo?: 'numeric' } = {}) => (
    <Campo rotulo={rotulo} erro={erros[`endereco.${campo}`]} {...(extra.opcional ? { opcional: true } : {})}>{(l) => (
      <input {...l} className="entrada" autoComplete="off" inputMode={extra.modo} value={end[campo] ?? ''} onChange={(e) => mudarEnd(campo, e.target.value)} onBlur={() => { if (campo === 'cep') mudarEnd('cep', formatarCep(end.cep)) }} />
    )}</Campo>
  )
  return (
    <Dialogo titulo={cliente ? 'Editar cliente' : 'Novo cliente'} aoFechar={aoFechar} largo>
      <form ref={forma} className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
        <Campo rotulo="Nome" erro={erros.nome}>{(l) => <input {...l} className="entrada" autoFocus autoComplete="off" value={d.nome} onChange={(e) => mudar('nome', e.target.value)} />}</Campo>
        <div className="duas">
          <Campo rotulo="E-mail" erro={erros.email}>{(l) => <input {...l} className="entrada" type="email" inputMode="email" autoComplete="off" value={d.email} onChange={(e) => mudar('email', e.target.value)} />}</Campo>
          <Campo rotulo="Telefone com DDD" erro={erros.telefone}>{(l) => <input {...l} className="entrada" type="tel" inputMode="tel" autoComplete="off" value={d.telefone} onChange={(e) => mudar('telefone', e.target.value)} onBlur={() => { if (d.telefone) mudar('telefone', formatarTelefone(d.telefone)) }} />}</Campo>
        </div>
        <fieldset className="formulario">
          <legend className="forte">Endereço de entrega <span className="texto-3">(opcional)</span></legend>
          <div className="endereco-linha endereco-linha--tres">{campoEnd('rua', 'Rua')}{campoEnd('cep', 'CEP', { modo: 'numeric' })}{campoEnd('numero', 'Número')}</div>
          <div className="endereco-linha">{campoEnd('complemento', 'Complemento', { opcional: true })}{campoEnd('bairro', 'Bairro')}</div>
          <div className="endereco-linha">{campoEnd('cidade', 'Cidade')}
            <Campo rotulo="Estado" erro={erros['endereco.uf']}>{(l) => <select {...l} className="entrada" value={end.uf} onChange={(e) => mudarEnd('uf', e.target.value)}><option value="">Escolha</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select>}</Campo>
          </div>
        </fieldset>
        <Campo rotulo="Observações" opcional>{(l) => <textarea {...l} className="entrada" maxLength={500} value={d.observacoes} onChange={(e) => mudar('observacoes', e.target.value)} />}</Campo>
        <div role="alert">{geral && <MensagemErro>{geral}</MensagemErro>}</div>
        <div className="dialogo__acoes">
          <button type="button" className="botao" onClick={aoFechar}>Voltar</button>
          <button className="botao botao--principal" disabled={ocupado}>{cliente ? 'Salvar alterações' : 'Cadastrar cliente'}</button>
        </div>
      </form>
    </Dialogo>
  )
}
