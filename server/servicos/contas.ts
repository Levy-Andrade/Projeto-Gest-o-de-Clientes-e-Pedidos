import type { Cliente, Empresa, SessaoLoja, SessaoPainel, Usuario } from '../../compartilhado/tipos.js'
import type { z } from 'zod'
import type { Contexto } from '../contexto.js'
import { EMPRESA_LOJA } from '../contexto.js'
import { ErroApi, erroNoCampo, restricaoUnicaViolada } from '../erros.js'
import { clientes } from '../repositorios/clientes.js'
import type { UsuarioLogado } from '../repositorios/contas.js'
import { contas } from '../repositorios/contas.js'
import { conferirSenha, gerarHash } from '../seguranca/senhas.js'
import { tentativas } from '../seguranca/tentativas.js'
import type { cadastroLojaSchema, cadastroPainelSchema, contaSchema, entrarSchema } from '../validacao.js'

type Entrar = z.output<typeof entrarSchema>

const credencialErrada = () => new ErroApi(401, 'E-mail ou senha não conferem.')

/** O cliente não vê as anotações internas da equipe. */
export const semAnotacoes = (c: Cliente): Cliente => ({ ...c, observacoes: '' })

const paraUsuario = ({ id, nome, email, perfil }: UsuarioLogado): Usuario => ({ id, nome, email, perfil })

async function sessaoPainel(ctx: Contexto, usuario: UsuarioLogado): Promise<SessaoPainel> {
  return {
    token: await ctx.tokens.emitir('painel', usuario.id),
    usuario: paraUsuario(usuario),
    empresa: await contas.empresa(ctx.banco, usuario.empresaId),
  }
}

export async function entrarPainel(ctx: Contexto, d: Entrar, ip: string): Promise<SessaoPainel> {
  await tentativas.entrada(ctx.banco, 'painel', ip, d.email)
  const credencial = await contas.credencial(ctx.banco, d.email)
  if (!(await conferirSenha(d.senha, credencial?.senhaHash ?? null)) || !credencial) throw credencialErrada()
  const usuario = await contas.usuario(ctx.banco, credencial.id)
  if (!usuario) throw credencialErrada()
  await tentativas.zerar(ctx.banco, 'painel', ip, d.email)
  return sessaoPainel(ctx, usuario)
}

/** Cada cadastro abre uma empresa nova e vazia, isolada das outras. */
export async function cadastrarPainel(ctx: Contexto, d: z.output<typeof cadastroPainelSchema>, ip: string): Promise<SessaoPainel> {
  await tentativas.cadastro(ctx.banco, 'painel', ip)
  const senhaHash = await gerarHash(d.senha)
  try {
    const usuario = await ctx.banco.transacao(async (tx) => {
      const empresaId = await contas.criarEmpresa(tx, d.empresa)
      return contas.criarUsuario(tx, { empresaId, nome: d.nome, email: d.email, senhaHash, perfil: 'Administrador' })
    })
    return await sessaoPainel(ctx, usuario)
  } catch (erro) {
    if (restricaoUnicaViolada(erro) === 'usuarios_email_unico') {
      throw erroNoCampo(409, 'email', 'Já existe uma conta com este e-mail. Entre com ela ou use outro.')
    }
    throw erro
  }
}

export async function euPainel(ctx: Contexto, u: UsuarioLogado): Promise<{ usuario: Usuario; empresa: Empresa }> {
  return { usuario: paraUsuario(u), empresa: await contas.empresa(ctx.banco, u.empresaId) }
}

async function clienteDaLoja(ctx: Contexto, id: number): Promise<Cliente> {
  const cliente = await clientes.buscar(ctx.banco, EMPRESA_LOJA, id)
  if (!cliente?.ativo) throw new ErroApi(401, 'Sua sessão terminou. Entre de novo.')
  return semAnotacoes(cliente)
}

/** Confere o token e se a conta continua ativa a cada chamada. */
export async function clienteDoToken(ctx: Contexto, cabecalho: string | undefined): Promise<Cliente> {
  return clienteDaLoja(ctx, await ctx.tokens.conferir('loja', cabecalho))
}

export async function entrarLoja(ctx: Contexto, d: Entrar, ip: string): Promise<SessaoLoja> {
  await tentativas.entrada(ctx.banco, 'loja', ip, d.email)
  const credencial = await clientes.credencial(ctx.banco, EMPRESA_LOJA, d.email)
  if (!(await conferirSenha(d.senha, credencial?.senhaHash ?? null)) || !credencial) throw credencialErrada()
  await tentativas.zerar(ctx.banco, 'loja', ip, d.email)
  return { token: await ctx.tokens.emitir('loja', credencial.id), cliente: await clienteDaLoja(ctx, credencial.id) }
}

/**
 * Se o e-mail já foi cadastrado pela equipe no painel, o cadastro também é recusado: sem
 * confirmar o e-mail, criar a senha daria a qualquer pessoa acesso aos pedidos antigos.
 */
export async function cadastrarLoja(ctx: Contexto, d: z.output<typeof cadastroLojaSchema>, ip: string): Promise<SessaoLoja> {
  await tentativas.cadastro(ctx.banco, 'loja', ip)
  const senhaHash = await gerarHash(d.senha)
  try {
    const id = await clientes.criar(ctx.banco, EMPRESA_LOJA, {
      nome: d.nome, email: d.email, telefone: d.telefone, endereco: null, observacoes: '', ativo: true, senhaHash,
    })
    return { token: await ctx.tokens.emitir('loja', id), cliente: await clienteDaLoja(ctx, id) }
  } catch (erro) {
    if (restricaoUnicaViolada(erro) === 'clientes_email_unico') {
      throw erroNoCampo(409, 'email', 'Já existe um cadastro com este e-mail. Entre com ele ou fale com a loja.')
    }
    throw erro
  }
}

export async function atualizarConta(ctx: Contexto, id: number, d: z.output<typeof contaSchema>): Promise<Cliente> {
  await ctx.banco.transacao(async (tx) => {
    const atual = await clientes.buscar(tx, EMPRESA_LOJA, id)
    if (!atual) throw new ErroApi(401, 'Sua sessão terminou. Entre de novo.')
    await clientes.atualizar(tx, EMPRESA_LOJA, id, {
      ...atual, nome: d.nome, telefone: d.telefone, endereco: d.endereco === undefined ? atual.endereco : d.endereco,
    })
  })
  return clienteDaLoja(ctx, id)
}
