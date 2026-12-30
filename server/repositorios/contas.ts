import type { Empresa, Usuario } from '../../compartilhado/tipos.js'
import type { Consulta } from '../banco/tipos.js'

export interface UsuarioLogado extends Usuario {
  empresaId: number
}

interface LinhaEmpresa {
  nome: string
  segmento: Empresa['segmento']
  vende_por: Empresa['vendePor']
  equipe: Empresa['equipe']
}

const paraEmpresa = (l: LinhaEmpresa): Empresa => ({
  nome: l.nome,
  segmento: l.segmento,
  vendePor: l.vende_por,
  equipe: l.equipe,
})

const COLUNAS_USUARIO = 'id, nome, email, perfil, empresa_id AS "empresaId"'

export const contas = {
  async credencial(c: Consulta, email: string): Promise<{ id: number; senhaHash: string } | null> {
    const [l] = await c.consultar<{ id: number; senhaHash: string }>(
      'SELECT id, senha_hash AS "senhaHash" FROM usuarios WHERE email = $1 AND ativo',
      [email],
    )
    return l ?? null
  },

  async usuario(c: Consulta, id: number): Promise<UsuarioLogado | null> {
    const [l] = await c.consultar<UsuarioLogado>(`SELECT ${COLUNAS_USUARIO} FROM usuarios WHERE id = $1 AND ativo`, [id])
    return l ?? null
  },

  equipe(c: Consulta, empresaId: number): Promise<Usuario[]> {
    return c.consultar<Usuario>(
      'SELECT id, nome, email, perfil FROM usuarios WHERE empresa_id = $1 AND ativo ORDER BY id',
      [empresaId],
    )
  },

  async criarUsuario(
    c: Consulta,
    u: { empresaId: number; nome: string; email: string; senhaHash: string; perfil: Usuario['perfil'] },
  ): Promise<UsuarioLogado> {
    const [l] = await c.consultar<UsuarioLogado>(
      `INSERT INTO usuarios (empresa_id, nome, email, senha_hash, perfil) VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUNAS_USUARIO}`,
      [u.empresaId, u.nome, u.email, u.senhaHash, u.perfil],
    )
    return l as UsuarioLogado
  },

  async empresa(c: Consulta, id: number): Promise<Empresa> {
    const [l] = await c.consultar<LinhaEmpresa>('SELECT nome, segmento, vende_por, equipe FROM empresas WHERE id = $1', [id])
    return paraEmpresa(l as LinhaEmpresa)
  },

  async criarEmpresa(c: Consulta, e: Empresa): Promise<number> {
    const [l] = await c.consultar<{ id: number }>(
      'INSERT INTO empresas (nome, segmento, vende_por, equipe) VALUES ($1, $2, $3, $4) RETURNING id',
      [e.nome, e.segmento, e.vendePor, e.equipe],
    )
    return (l as { id: number }).id
  },

  async atualizarEmpresa(c: Consulta, id: number, e: Empresa): Promise<Empresa> {
    const [l] = await c.consultar<LinhaEmpresa>(
      `UPDATE empresas SET nome = $2, segmento = $3, vende_por = $4, equipe = $5 WHERE id = $1
       RETURNING nome, segmento, vende_por, equipe`,
      [id, e.nome, e.segmento, e.vendePor, e.equipe],
    )
    return paraEmpresa(l as LinhaEmpresa)
  },
}
