import { paraReais } from '../../compartilhado/regras.js'
import type { Cliente, Endereco, Lista } from '../../compartilhado/tipos.js'
import type { Consulta } from '../banco/tipos.js'
import type { FiltroClientes } from '../validacao.js'
import { Filtros, contendo, montarLista } from './filtros.js'

interface LinhaCliente {
  id: number
  nome: string
  email: string
  telefone: string
  endereco: Endereco | null
  ativo: boolean
  observacoes: string
  criado_em: Date
  total_pedidos: number
  gasto_centavos: number
  ultimo_pedido_em: Date | null
}

const SELECAO = `
  SELECT c.id, c.nome, c.email, c.telefone, c.endereco, c.ativo, c.observacoes, c.criado_em,
         r.total_pedidos, r.gasto_centavos, r.ultimo_pedido_em
  FROM clientes c
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS total_pedidos,
           coalesce(sum(p.total_centavos) FILTER (WHERE p.status NOT IN ('Pendente', 'Cancelado')), 0)::float8 AS gasto_centavos,
           max(p.criado_em) AS ultimo_pedido_em
    FROM pedidos p WHERE p.empresa_id = c.empresa_id AND p.cliente_id = c.id
  ) r`

const ORDENS: Record<FiltroClientes['ordem']['campo'], string> = {
  nome: 'sem_acento(c.nome)',
  criadoEm: 'c.criado_em',
  totalGasto: 'r.gasto_centavos',
  totalPedidos: 'r.total_pedidos',
  ultimoPedidoEm: 'r.ultimo_pedido_em',
}

function paraCliente(l: LinhaCliente): Cliente {
  return {
    id: l.id,
    nome: l.nome,
    email: l.email,
    telefone: l.telefone,
    endereco: l.endereco,
    ativo: l.ativo,
    observacoes: l.observacoes,
    criadoEm: l.criado_em.toISOString(),
    totalPedidos: l.total_pedidos,
    totalGasto: paraReais(l.gasto_centavos),
    ultimoPedidoEm: l.ultimo_pedido_em?.toISOString() ?? null,
  }
}

export interface DadosCliente {
  nome: string
  email: string
  telefone: string
  endereco: Endereco | null
  observacoes: string
  ativo: boolean
}

export const clientes = {
  async listar(c: Consulta, empresaId: number, f: FiltroClientes): Promise<Lista<Cliente>> {
    const filtros = new Filtros(empresaId, 'c.empresa_id')
    if (f.ativo !== undefined) filtros.e('c.ativo = ?', f.ativo)
    if (f.busca) {
      filtros.e(
        `sem_acento(c.nome) LIKE sem_acento(?) OR c.email LIKE lower(?) OR c.telefone LIKE ? OR sem_acento(c.endereco->>'cidade') LIKE sem_acento(?)`,
        contendo(f.busca),
      )
    }
    const [total] = await c.consultar<{ n: number }>(`SELECT count(*)::int AS n FROM clientes c ${filtros.where}`, filtros.valores)
    const { sql, valores } = filtros.pagina(f.pagina, f.porPagina)
    const linhas = await c.consultar<LinhaCliente>(
      `${SELECAO} ${filtros.where}
       ORDER BY ${ORDENS[f.ordem.campo]} ${f.ordem.decrescente ? 'DESC' : 'ASC'} NULLS LAST, c.id ${sql}`,
      valores,
    )
    return montarLista(linhas.map(paraCliente), total?.n ?? 0, f.pagina, f.porPagina)
  },

  async buscar(c: Consulta, empresaId: number, id: number): Promise<Cliente | null> {
    const [l] = await c.consultar<LinhaCliente>(`${SELECAO} WHERE c.empresa_id = $1 AND c.id = $2`, [empresaId, id])
    return l ? paraCliente(l) : null
  },

  /** Trava a linha até o fim da transação: pedidos do mesmo cliente passam um por vez. */
  async travar(c: Consulta, empresaId: number, id: number): Promise<{ ativo: boolean } | null> {
    const [l] = await c.consultar<{ ativo: boolean }>(
      'SELECT ativo FROM clientes WHERE empresa_id = $1 AND id = $2 FOR UPDATE',
      [empresaId, id],
    )
    return l ?? null
  },

  async credencial(c: Consulta, empresaId: number, email: string): Promise<{ id: number; senhaHash: string } | null> {
    const [l] = await c.consultar<{ id: number; senhaHash: string }>(
      `SELECT id, senha_hash AS "senhaHash" FROM clientes
       WHERE empresa_id = $1 AND email = $2 AND ativo AND senha_hash IS NOT NULL`,
      [empresaId, email],
    )
    return l ?? null
  },

  async criar(c: Consulta, empresaId: number, d: DadosCliente & { senhaHash?: string }): Promise<number> {
    const [l] = await c.consultar<{ id: number }>(
      `INSERT INTO clientes (empresa_id, nome, email, telefone, endereco, observacoes, ativo, senha_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [empresaId, d.nome, d.email, d.telefone, d.endereco && JSON.stringify(d.endereco), d.observacoes, d.ativo, d.senhaHash ?? null],
    )
    return (l as { id: number }).id
  },

  async atualizar(c: Consulta, empresaId: number, id: number, d: DadosCliente): Promise<void> {
    await c.consultar(
      `UPDATE clientes SET nome = $3, email = $4, telefone = $5, endereco = $6, observacoes = $7, ativo = $8
       WHERE empresa_id = $1 AND id = $2`,
      [empresaId, id, d.nome, d.email, d.telefone, d.endereco && JSON.stringify(d.endereco), d.observacoes, d.ativo],
    )
  },

  async desativar(c: Consulta, empresaId: number, id: number): Promise<void> {
    await c.consultar('UPDATE clientes SET ativo = false WHERE empresa_id = $1 AND id = $2', [empresaId, id])
  },

  async excluir(c: Consulta, empresaId: number, id: number): Promise<void> {
    await c.consultar('DELETE FROM clientes WHERE empresa_id = $1 AND id = $2', [empresaId, id])
  },
}
