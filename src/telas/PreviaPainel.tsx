import { MiniGrade } from '../pecas/MiniGrade'
import type { Empresa } from '../servicos'
import { CANAIS, EQUIPES, SEGMENTOS } from '../uteis/segmentos'
import { formatarMoeda } from '../uteis/formato'

const TONS: Record<Empresa['segmento'], string[]> = {
  moda: ['#17161a', '#f2f0ee', '#5b21b6'], beleza: ['#d98a94', '#e8694f', '#6e1f3a'], alimentacao: ['#8a8494', '#8a8494', '#8a8494'], outro: ['#8a8494', '#8a8494', '#8a8494'],
}
const ESTOQUES = [12, 20, 7, 2, 16, 9, 0, 11, 5, 18, 14, 3]

export function PreviaPainel({ empresa, dono }: { empresa: Empresa; dono: string }) {
  const ramo = SEGMENTOS[empresa.segmento]
  const nome = empresa.nome.trim() || 'Sua empresa'
  const canais = CANAIS.filter((c) => empresa.vendePor.includes(c.id)).map((c) => c.nome)
  const cores = ramo.opcao1.exemplos.map((n, i) => ({ id: n, nome: n, hex: TONS[ramo.id][i] ?? '#8a8494', imagens: [] }))
  const tamanhos = ramo.opcao2.exemplos
  const variacoes = cores.flatMap((c, i) => tamanhos.map((t, j) => ({ sku: `${i}-${j}`, cor: c.id, tamanho: t, estoque: ESTOQUES[(i * 4 + j) % 12] ?? 6 })))
  return (
    <figure className="previa sempre-escuro" aria-label="Prévia do seu painel">
      <div className="previa__quadro cantos" aria-hidden key={ramo.id}>
        <div className="previa__menu">
          <span className="marca__letra cantos">{nome.charAt(0).toUpperCase()}</span>
          <i /><i /><i /><i />
        </div>
        <div className="previa__tela">
          <div className="previa__topo"><b className="elipse">{nome}</b><small className="elipse">{dono.trim() || 'Você'}, {EQUIPES.find((e) => e.id === empresa.equipe)?.nome.toLowerCase()}</small></div>
          <div className="previa__produto">
            <div className="pilha pilha--curta">
              <small>Produto</small>
              <b>{ramo.produtoExemplo}</b>
              <span>{formatarMoeda(ramo.precoExemplo)}</span>
            </div>
            <table>
              <thead><tr><th>{ramo.opcao1.nome}</th>{tamanhos.map((t) => <th key={t}>{t}</th>)}</tr></thead>
              <tbody>
                {cores.map((c) => (
                  <tr key={c.id}>
                    <th>{ramo.temTom && <span className="amostra" style={{ background: c.hex }} />}{c.nome}</th>
                    {tamanhos.map((t) => <td key={t}>{variacoes.find((v) => v.cor === c.id && v.tamanho === t)?.estoque}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            <MiniGrade produto={{ cores, tamanhos, variacoes }} />
          </div>
          <div><small>Categorias</small><p>{ramo.categorias.slice(0, 5).join(', ')}</p></div>
          <div><small>Pedidos chegam por</small><p>{canais.length ? canais.join(', ') : 'Escolha como você vende'}</p></div>
        </div>
      </div>
      <figcaption>Prévia com números de exemplo. Seu painel começa vazio.</figcaption>
    </figure>
  )
}
