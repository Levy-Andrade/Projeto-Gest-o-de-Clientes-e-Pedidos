import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Resumo } from '../servicos'
import { formatarCompacto, formatarDia, formatarDiaLongo, formatarMoeda, plural } from '../uteis/formato'

const ALTURA = 230
const MARGEM = { cima: 12, baixo: 28, esq: 46, dir: 4 }

function degraus(maximo: number): number[] {
  if (maximo <= 0) return [0, 100, 200]
  const bruto = maximo / 3
  const grandeza = 10 ** Math.floor(Math.log10(bruto))
  const passo = ([1, 2, 2.5, 5, 10].find((m) => m * grandeza >= bruto) ?? 10) * grandeza
  return Array.from({ length: Math.ceil(maximo / passo) + 1 }, (_, i) => i * passo)
}

/** Faturamento por dia. Setas percorrem os dias, o leitor de tela ouve o valor, e há uma tabela com os mesmos números. */
export function GraficoVendas({ dados }: { dados: Resumo['vendasPorDia'] }) {
  const caixa = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(680)
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const [tabela, setTabela] = useState(false)
  const dica = useId()

  useEffect(() => {
    const el = caixa.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(([e]) => { if (e && e.contentRect.width > 0) setLargura(Math.round(e.contentRect.width)) })
    obs.observe(el)
    return () => obs.disconnect()
  }, [tabela])

  const n = dados.length
  const marcas = degraus(Math.max(...dados.map((d) => d.total)))
  const topo = marcas.at(-1) ?? 1
  const util = { l: largura - MARGEM.esq - MARGEM.dir, a: ALTURA - MARGEM.cima - MARGEM.baixo }
  const faixa = util.l / n
  const barra = Math.min(36, Math.max(2, faixa - Math.max(2, faixa * 0.28)))
  const x = (i: number) => MARGEM.esq + faixa * i + (faixa - barra) / 2
  const y = (v: number) => MARGEM.cima + util.a * (1 - v / topo)
  const cadaRotulo = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(util.l / 84))))
  const total = dados.reduce((s, d) => s + d.total, 0)
  const melhor = dados.reduce((m, d) => (d.total > m.total ? d : m), dados[0] ?? { dia: '', total: 0, pedidos: 0 })
  const sel = escolhido === null ? undefined : dados[escolhido]

  const teclado = (e: KeyboardEvent) => {
    const atual = escolhido ?? n
    const novo = { ArrowLeft: atual - 1, ArrowRight: escolhido === null ? 0 : atual + 1, Home: 0, End: n - 1, PageUp: atual - 7, PageDown: atual + 7 }[e.key]
    if (e.key === 'Escape') { setEscolhido(null); return }
    if (novo === undefined) return
    e.preventDefault()
    setEscolhido(Math.min(n - 1, Math.max(0, novo)))
  }
  const ponteiro = (e: PointerEvent<SVGSVGElement>) => {
    const pos = e.clientX - e.currentTarget.getBoundingClientRect().left - MARGEM.esq
    setEscolhido(pos < 0 ? null : Math.min(n - 1, Math.floor(pos / faixa)))
  }

  return (
    <figure className="grafico">
      <div className="grafico__topo">
        <h2>Faturamento por dia</h2>
        <button type="button" className="elo pequeno" aria-pressed={tabela} onClick={() => { setTabela(!tabela); setEscolhido(null) }}>{tabela ? 'Ver gráfico' : 'Ver em tabela'}</button>
      </div>
      {tabela ? (
        // A área rola, então precisa receber foco para rolar pelo teclado.
        <div className="grafico__tabela" tabIndex={0} role="region" aria-label="Faturamento por dia, em tabela">
          <table className="tabela">
            <thead><tr><th>Dia</th><th className="numero">Pedidos feitos</th><th className="numero">Faturamento</th></tr></thead>
            <tbody>{[...dados].reverse().map((d) => <tr key={d.dia}><td>{formatarDiaLongo(d.dia)}</td><td className="numero">{d.pedidos}</td><td className="numero">{formatarMoeda(d.total)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="grafico__area" ref={caixa}>
          <svg
            width={largura} height={ALTURA} viewBox={`0 0 ${largura} ${ALTURA}`} role="application" aria-roledescription="gráfico de barras"
            aria-label={`Faturamento dos últimos ${n} dias: ${formatarMoeda(total)}. Melhor dia: ${melhor.dia && formatarDiaLongo(melhor.dia)}, com ${formatarMoeda(melhor.total)}. Use as setas para ouvir cada dia.`}
            tabIndex={0} onKeyDown={teclado} onPointerMove={ponteiro} onPointerDown={ponteiro} onPointerLeave={() => setEscolhido(null)} onBlur={() => setEscolhido(null)}
          >
            {marcas.map((m) => (
              <g key={m}>
                <line x1={MARGEM.esq} x2={largura} y1={y(m)} y2={y(m)} className={m === 0 ? 'grafico__base' : 'grafico__guia'} />
                <text x={MARGEM.esq - 8} y={y(m) + 4} textAnchor="end">{formatarCompacto(m)}</text>
              </g>
            ))}
            {escolhido !== null && <rect className="grafico__faixa" x={MARGEM.esq + faixa * escolhido} width={faixa} y={MARGEM.cima} height={util.a} />}
            {dados.map((d, i) => {
              const h = Math.max(0, y(0) - y(d.total))
              const r = Math.min(4, barra / 2, h)
              return h > 0 && (
                <path key={d.dia} className="grafico__barra" data-apagada={(escolhido !== null && escolhido !== i) || undefined}
                  d={`M${x(i)} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${barra - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />
              )
            })}
            {dados.map((d, i) => (n - 1 - i) % cadaRotulo === 0 && (
              <text key={d.dia} x={Math.min(largura - 22, Math.max(MARGEM.esq + 18, x(i) + barra / 2))} y={ALTURA - 8} textAnchor="middle">{formatarDia(d.dia).replace(/ de |\./g, ' ').trim()}</text>
            ))}
          </svg>
          {sel && escolhido !== null && (
            <div className="grafico__dica" id={dica} style={{ left: Math.min(largura - 96, Math.max(96, x(escolhido) + barra / 2)) }}>
              <span>{formatarDiaLongo(sel.dia)}</span><b>{formatarMoeda(sel.total)}</b><span>{plural(sel.pedidos, 'pedido feito', 'pedidos feitos')}</span>
            </div>
          )}
          <p className="so-leitor" aria-live="polite">{sel && `${formatarDiaLongo(sel.dia)}: ${formatarMoeda(sel.total)}, ${plural(sel.pedidos, 'pedido feito', 'pedidos feitos')}`}</p>
        </div>
      )}
    </figure>
  )
}
