import { randomBytes } from 'node:crypto'
import { criarApp } from '../../server/app.js'
import { migrar } from '../../server/banco/migrar.js'
import { abrirPglite } from '../../server/banco/pglite.js'
import { abrirPostgres } from '../../server/banco/postgres.js'
import type { Banco } from '../../server/banco/tipos.js'
import { catalogo } from '../../server/catalogo.js'
import type { Config } from '../../server/config.js'
import { lerConfig } from '../../server/config.js'
import { semearExemplos } from '../../server/exemplos.js'
import type { ProvedorPagamento } from '../../server/pagamentos/provedor.js'
import type { ErroDeCampo, SessaoLoja, SessaoPainel } from '../../compartilhado/tipos.js'

export const HOJE = new Date('2026-07-07T18:30:00Z')

/** Com TESTE_DATABASE_URL a mesma suíte roda num Postgres de verdade, cada arquivo em um esquema próprio. */
export const urlPostgres = process.env.TESTE_DATABASE_URL

export async function abrirBanco(): Promise<Banco> {
  if (!urlPostgres) {
    const banco = await abrirPglite()
    await migrar(banco)
    return banco
  }
  const esquema = `teste_${randomBytes(6).toString('hex')}`
  const administrador = abrirPostgres(urlPostgres, { conexoes: 1 })
  await administrador.executarScript(`CREATE SCHEMA ${esquema}`)
  const banco = abrirPostgres(urlPostgres, { conexoes: 10, esquema })
  await migrar(banco)
  return {
    ...banco,
    async encerrar() {
      await banco.encerrar()
      await administrador.executarScript(`DROP SCHEMA ${esquema} CASCADE`)
      await administrador.encerrar()
    },
  }
}

export interface Resposta<T> {
  status: number
  cabecalhos: Headers
  dados: T
  mensagem: string
  erros: ErroDeCampo[]
}

export type Api = Awaited<ReturnType<typeof montarApi>>

export async function montarApi(opcoes: { exemplos?: boolean; provedor?: ProvedorPagamento; config?: Partial<Config>; agora?: () => Date } = {}) {
  const banco = await abrirBanco()
  if (opcoes.exemplos ?? true) await semearExemplos(banco, catalogo, HOJE)
  const app = criarApp({
    banco,
    config: { ...lerConfig({ CONFIAR_PROXY: '1' }), ...opcoes.config },
    agora: opcoes.agora ?? (() => HOJE),
    ...(opcoes.provedor ? { provedor: opcoes.provedor } : {}),
  })

  let rede = 0
  async function chamar<T = unknown>(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    extra: { token?: string; chave?: string; ip?: string; cabecalhos?: Record<string, string> } = {},
  ): Promise<Resposta<T>> {
    const r = await app.request(`http://api.teste/api${caminho}`, {
      method: metodo,
      headers: {
        ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(extra.token ? { Authorization: `Bearer ${extra.token}` } : {}),
        ...(extra.chave ? { 'Idempotency-Key': extra.chave } : {}),
        // Cada chamada vem de uma rede diferente, para o limite de tentativas não atrapalhar.
        'X-Real-IP': extra.ip ?? `10.0.${Math.floor(++rede / 250)}.${rede % 250}`,
        ...extra.cabecalhos,
      },
      ...(corpo === undefined ? {} : { body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }),
    })
    const json = (await r.json()) as { dados?: T; mensagem?: string; erros?: ErroDeCampo[] }
    return { status: r.status, cabecalhos: r.headers, dados: json.dados as T, mensagem: json.mensagem ?? '', erros: json.erros ?? [] }
  }

  return {
    app,
    banco,
    chamar,
    encerrar: () => banco.encerrar(),
    async entrarPainel(email = 'demo@nucleo.com', senha = 'nucleo123') {
      return (await chamar<SessaoPainel>('POST', '/auth/entrar', { email, senha })).dados.token
    },
    async entrarLoja(email = 'cliente@exemplo.com', senha = 'nucleo123') {
      return (await chamar<SessaoLoja>('POST', '/loja/conta/entrar', { email, senha })).dados.token
    },
    async novaEmpresa(nome: string) {
      const r = await chamar<SessaoPainel>('POST', '/auth/cadastro', {
        nome: `Dona ${nome}`, email: `${nome.toLowerCase()}@exemplo.com`, senha: 'senha1234',
        empresa: { nome, segmento: 'alimentacao', vendePor: ['whatsapp'], equipe: 'so-eu' },
      })
      return r.dados.token
    },
    async novoCliente(usuario: string) {
      const r = await chamar<SessaoLoja>('POST', '/loja/conta/cadastro', {
        nome: `Cliente ${usuario}`, email: `${usuario}@exemplo.com`, telefone: '11900009999', senha: 'senha1234',
      })
      return r.dados
    },
    async estoqueDe(sku: string) {
      const [l] = await banco.consultar<{ estoque: number }>('SELECT estoque FROM variacoes WHERE empresa_id = 1 AND sku = $1', [sku])
      return l?.estoque
    },
  }
}

export const ENDERECO = { cep: '01000100', rua: 'Rua do Teste', numero: '10', bairro: 'Centro', cidade: 'São Paulo', uf: 'sp' }

export const compra = (sku: string, quantidade = 1, extra: object = {}) => ({
  itens: [{ sku, quantidade }], pagamento: 'pix', endereco: ENDERECO, ...extra,
})
