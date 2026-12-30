import type { Produto } from '../servicos'

const CHEIO = 20

/** Estoque de cada combinação em miniatura. Uma linha por cor, uma casa por tamanho. */
export function MiniGrade({ produto }: { produto: Pick<Produto, 'cores' | 'tamanhos' | 'variacoes'> }) {
  const total = produto.variacoes.reduce((s, v) => s + v.estoque, 0)
  const baixos = produto.variacoes.filter((v) => v.estoque > 0 && v.estoque <= 3).length
  const zerados = produto.variacoes.filter((v) => v.estoque === 0).length
  return (
    <span className="minigrade" role="img" aria-label={`Estoque: ${total} no total, ${baixos} combinações quase acabando e ${zerados} em falta`}>
      {produto.cores.slice(0, 4).map((cor) => (
        <span className="minigrade__linha" key={cor.id}>
          <span className="minigrade__cor" style={{ background: cor.hex }} />
          {produto.tamanhos.slice(0, 6).map((t) => {
            const v = produto.variacoes.find((x) => x.cor === cor.id && x.tamanho === t)
            const n = v?.estoque ?? 0
            const classe = n === 0 ? ' minigrade__casa--zero' : n <= 3 ? ' minigrade__casa--baixo' : ''
            return (
              <span key={t} className={`minigrade__casa${classe}`} title={v ? `${cor.nome}, ${t}: ${n}` : `${cor.nome}, ${t}: não existe`}>
                <i style={{ height: `${Math.min(100, (n / CHEIO) * 100)}%` }} />
              </span>
            )
          })}
        </span>
      ))}
    </span>
  )
}
