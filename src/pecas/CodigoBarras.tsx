// Code 39: cada letra tem 5 barras e 4 espaços; "l" é largo e "f" é fino. Leitores comuns de balcão reconhecem.
const TABELA: Record<string, string> = {
  '0': 'fffllflff', '1': 'lfflffffl', '2': 'ffllffffl', '3': 'lfllfffff', '4': 'fffllfffl', '5': 'lffllffff',
  '6': 'fflllffff', '7': 'ffflfflfl', '8': 'lfflfflff', '9': 'ffllfflff', A: 'lfffflffl', B: 'fflfflffl',
  C: 'lflfflfff', D: 'ffffllffl', E: 'lfffllfff', F: 'fflfllfff', G: 'fffffllfl', H: 'lffffllff',
  I: 'fflffllff', J: 'fffflllff', K: 'lffffffll', L: 'fflffffll', M: 'lflfffflf', N: 'fffflffll',
  O: 'lffflfflf', P: 'fflflfflf', Q: 'fffffflll', R: 'lfffffllf', S: 'fflfffllf', T: 'fffflfllf',
  U: 'llffffffl', V: 'fllfffffl', W: 'lllffffff', X: 'flfflfffl', Y: 'llfflffff', Z: 'fllflffff',
  '-': 'flfffflfl', '*': 'flfflflff',
}

export function CodigoBarras({ texto, altura = 44 }: { texto: string; altura?: number }) {
  const barras: { x: number; l: number }[] = []
  let x = 0
  for (const letra of `*${texto}*`) {
    for (const [i, tipo] of [...(TABELA[letra] ?? '')].entries()) {
      const l = tipo === 'l' ? 2.5 : 1
      if (i % 2 === 0) barras.push({ x, l })
      x += l
    }
    x += 1
  }
  return (
    <svg className="barras" viewBox={`0 0 ${x - 1} 20`} height={altura} preserveAspectRatio="none" aria-hidden>
      {barras.map((b) => <rect key={b.x} x={b.x} width={b.l} height={20} fill="currentColor" />)}
    </svg>
  )
}
