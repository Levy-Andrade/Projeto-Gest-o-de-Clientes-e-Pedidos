import { SignJWT } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Cliente, SessaoLoja, SessaoPainel, Usuario } from '../../compartilhado/tipos.js'
import { lerConfig } from '../../server/config.js'
import { conferirSenha, gerarHash } from '../../server/seguranca/senhas.js'
import type { Api } from './apoio.js'
import { ENDERECO, montarApi } from './apoio.js'

const segredo = new TextEncoder().encode('x'.repeat(40))
let api: Api
beforeAll(async () => {
  api = await montarApi({ config: { jwtSegredo: segredo } })
})
afterAll(() => api.encerrar())

describe('senhas', () => {
  it('usam sal próprio e só conferem com a senha certa', async () => {
    const [a, b] = [await gerarHash('nucleo123'), await gerarHash('nucleo123')]
    expect(a).not.toBe(b)
    expect(a).not.toContain('nucleo123')
    expect(await conferirSenha('nucleo123', a)).toBe(true)
    expect(await conferirSenha('nucleo124', a)).toBe(false)
    expect(await conferirSenha('nucleo123', null)).toBe(false)
  })
})

describe('entrada no painel', () => {
  it('entra com a conta de demonstração e devolve usuário e empresa', async () => {
    const r = await api.chamar<SessaoPainel>('POST', '/auth/entrar', { email: ' DEMO@nucleo.com ', senha: 'nucleo123' })
    expect(r.status).toBe(200)
    expect(r.dados.usuario).toMatchObject({ email: 'demo@nucleo.com', perfil: 'Administrador' })
    expect(r.dados.empresa).toEqual({ nome: 'Núcleo', segmento: 'moda', vendePor: ['loja', 'whatsapp'], equipe: '2-5' })
    expect(JSON.stringify(r.dados)).not.toMatch(/scrypt|senha/i)
    const eu = await api.chamar<{ usuario: Usuario }>('GET', '/auth/eu', undefined, { token: r.dados.token })
    expect(eu.dados.usuario).toEqual(r.dados.usuario)
  })

  it('responde igual para e-mail inexistente e senha errada', async () => {
    const semConta = await api.chamar('POST', '/auth/entrar', { email: 'ninguem@exemplo.com', senha: 'nucleo123' })
    const senhaErrada = await api.chamar('POST', '/auth/entrar', { email: 'demo@nucleo.com', senha: 'errada123' })
    expect(semConta.status).toBe(401)
    expect([semConta.status, semConta.mensagem]).toEqual([senhaErrada.status, senhaErrada.mensagem])
  })

  it('trava depois de 8 tentativas na mesma rede, sem travar a conta para outras', async () => {
    const tentar = (senha: string, ip: string) => api.chamar('POST', '/auth/entrar', { email: 'operador@nucleo.com', senha }, { ip })
    const respostas = await Promise.all(Array.from({ length: 10 }, () => tentar('errada123', '203.0.113.7')))
    expect(respostas.filter((r) => r.status === 401)).toHaveLength(8)
    expect(respostas.filter((r) => r.status === 429)).toHaveLength(2)
    const bloqueada = await tentar('nucleo123', '203.0.113.7')
    expect(bloqueada.status).toBe(429)
    expect(bloqueada.cabecalhos.get('retry-after')).toBe('900')
    expect((await tentar('nucleo123', '203.0.113.8')).status).toBe(200)
    await api.banco.consultar(`UPDATE tentativas SET inicio = inicio - interval '16 minutes'`)
    expect((await tentar('nucleo123', '203.0.113.7')).status).toBe(200)
  })

  it('limita cadastros por rede', async () => {
    const criar = (n: number) =>
      api.chamar('POST', '/loja/conta/cadastro', { nome: 'Teste', email: `lote${n}@exemplo.com`, telefone: '11900000000', senha: 'senha1234' }, { ip: '203.0.113.9' })
    const status = []
    for (let n = 0; n < 11; n++) status.push((await criar(n)).status)
    expect(status).toEqual([...Array<number>(10).fill(201), 429])
  })
})

describe('tokens', () => {
  const forjar = (dados: { publico?: string; expira?: string; chave?: Uint8Array; emissor?: string }) =>
    new SignJWT().setProtectedHeader({ alg: 'HS256' }).setIssuer(dados.emissor ?? 'nucleo-api').setAudience(dados.publico ?? 'painel')
      .setSubject('1').setIssuedAt().setExpirationTime(dados.expira ?? '1h').sign(dados.chave ?? segredo)

  it('aceita só token íntegro, no prazo e do público certo', async () => {
    const ver = async (token?: string) => (await api.chamar('GET', '/auth/eu', undefined, token ? { token } : {})).status
    expect(await ver(await forjar({}))).toBe(200)
    expect(await ver()).toBe(401)
    expect(await ver('a.b.c')).toBe(401)
    expect(await ver(await forjar({ expira: '-1m' }))).toBe(401)
    expect(await ver(await forjar({ publico: 'loja' }))).toBe(401)
    expect(await ver(await forjar({ emissor: 'outro' }))).toBe(401)
    expect(await ver(await forjar({ chave: new TextEncoder().encode('y'.repeat(40)) }))).toBe(401)
    const semAssinatura = `${btoa('{"alg":"none"}')}.${btoa('{"sub":"1","aud":"painel","iss":"nucleo-api","exp":9999999999}')}.`.replaceAll('=', '')
    expect(await ver(semAssinatura)).toBe(401)
  })

  it('separa painel e loja', async () => {
    const [painel, loja] = [await api.entrarPainel(), await api.entrarLoja()]
    expect((await api.chamar('GET', '/pedidos', undefined, { token: loja })).status).toBe(401)
    expect((await api.chamar('GET', '/loja/pedidos', undefined, { token: painel })).status).toBe(401)
  })

  it('perde a validade quando a conta é desativada', async () => {
    const { token, cliente } = await api.novoCliente('desativada')
    await api.banco.consultar('UPDATE clientes SET ativo = false WHERE id = $1', [cliente.id])
    expect((await api.chamar('GET', '/loja/conta', undefined, { token })).status).toBe(401)
    expect((await api.chamar('POST', '/loja/conta/entrar', { email: 'desativada@exemplo.com', senha: 'senha1234' })).status).toBe(401)
  })
})

describe('perfis', () => {
  it('impede o operador de apagar e de mudar a empresa', async () => {
    const token = await api.entrarPainel('operador@nucleo.com')
    const empresa = { nome: 'Outra', segmento: 'moda', vendePor: ['loja'], equipe: '2-5' }
    expect((await api.chamar('PUT', '/empresa', empresa, { token })).status).toBe(403)
    expect((await api.chamar('DELETE', '/clientes/1', undefined, { token })).status).toBe(403)
    expect((await api.chamar('DELETE', '/produtos/1', undefined, { token })).status).toBe(403)
    expect((await api.chamar('GET', '/clientes', undefined, { token })).status).toBe(200)
    const equipe = await api.chamar<Usuario[]>('GET', '/equipe', undefined, { token })
    expect(equipe.dados.map((u) => u.perfil)).toEqual(['Administrador', 'Operador'])
  })
})

describe('conta da loja', () => {
  it('cadastra, edita e mantém o endereço', async () => {
    const { token, cliente } = await api.novoCliente('nova')
    expect(cliente).toMatchObject({ email: 'nova@exemplo.com', telefone: '(11) 90000-9999', totalPedidos: 0, endereco: null })
    const r = await api.chamar<Cliente>('PUT', '/loja/conta', { nome: 'Nova Pessoa', telefone: '1133334444', endereco: ENDERECO }, { token })
    expect(r.dados).toMatchObject({ nome: 'Nova Pessoa', telefone: '(11) 3333-4444', endereco: { cep: '01000-100', uf: 'SP' } })
    const semEndereco = await api.chamar<Cliente>('PUT', '/loja/conta', { nome: 'Nova Pessoa', telefone: '1133334444' }, { token })
    expect(semEndereco.dados.endereco?.cidade).toBe('São Paulo')
  })

  it('não entrega a conta de quem a equipe já tinha cadastrado', async () => {
    const r = await api.chamar<SessaoLoja>('POST', '/loja/conta/cadastro', {
      nome: 'Curioso', email: 'Rafael.Nogueira@exemplo.com', telefone: '11900000000', senha: 'senha1234',
    })
    expect(r.status).toBe(409)
    expect(r.erros[0]?.campo).toBe('email')
  })

  it('não mostra ao cliente as anotações da equipe', async () => {
    await api.banco.consultar(`UPDATE clientes SET observacoes = 'interno' WHERE empresa_id = 1 AND email = 'cliente@exemplo.com'`)
    const r = await api.chamar<Cliente>('GET', '/loja/conta', undefined, { token: await api.entrarLoja() })
    expect(r.dados.observacoes).toBe('')
  })

  it('explica cada campo errado em português', async () => {
    const r = await api.chamar('POST', '/loja/conta/cadastro', { nome: '', email: 'x', telefone: '123', senha: 'curta' })
    expect(r.status).toBe(422)
    expect(r.erros.map((e) => e.campo)).toEqual(['nome', 'email', 'telefone', 'senha'])
    const vazio = await api.chamar('POST', '/loja/conta/cadastro', {})
    expect(vazio.erros.map((e) => e.mensagem).join()).not.toMatch(/expected|invalid|undefined/i)
  })
})

describe('proteções gerais', () => {
  it('recusa JSON quebrado, tipo errado e corpo grande', async () => {
    expect((await api.chamar('POST', '/auth/entrar', '{"email":')).status).toBe(400)
    expect((await api.chamar('POST', '/auth/entrar', 'a=1', { cabecalhos: { 'Content-Type': 'text/plain' } })).status).toBe(400)
    expect((await api.chamar('POST', '/auth/entrar', { email: 'a', senha: 'x'.repeat(120_000) })).status).toBe(413)
    expect((await api.chamar('GET', '/nao-existe')).status).toBe(401)
    expect((await api.chamar('POST', '/auth/entrar', { email: 'a\u0000@b.com', senha: 'x' })).status).toBe(422)
  })

  it('libera só as origens da lista e manda cabeçalhos de segurança', async () => {
    const boa = await api.chamar('GET', '/saude', undefined, { cabecalhos: { Origin: 'http://localhost:5101' } })
    expect(boa.cabecalhos.get('access-control-allow-origin')).toBe('http://localhost:5101')
    expect(boa.cabecalhos.get('x-content-type-options')).toBe('nosniff')
    expect(boa.cabecalhos.get('content-security-policy')).toContain("default-src 'none'")
    const ruim = await api.chamar('GET', '/saude', undefined, { cabecalhos: { Origin: 'https://golpe.exemplo.com' } })
    expect(ruim.cabecalhos.get('access-control-allow-origin')).toBeNull()
  })

  it('exige configuração segura em produção', () => {
    expect(() => lerConfig({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL.*JWT_SEGREDO/)
    expect(() => lerConfig({ VERCEL: '1', DATABASE_URL: 'postgres://x', JWT_SEGREDO: 'curto' })).toThrow(/32 caracteres/)
    expect(() => lerConfig({ ORIGENS_PERMITIDAS: '*' })).toThrow(/inválido/)
    expect(() => lerConfig({ MERCADOPAGO_ACCESS_TOKEN: 'x' })).toThrow(/WEBHOOK_SEGREDO/)
    expect(lerConfig({}).jwtSegredo).not.toEqual(lerConfig({}).jwtSegredo)
  })
})
