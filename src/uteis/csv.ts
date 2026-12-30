/** CSV que o Excel em português abre direto: ponto e vírgula, vírgula decimal, UTF-8 com BOM e fim de linha do Windows. */
export function montarCsv(cabecalho: string[], linhas: (string | number)[][]): string {
  const celula = (valor: string | number) => {
    if (typeof valor === 'number') return valor.toFixed(2).replace('.', ',')
    // Texto que começa com estes sinais seria executado como fórmula pela planilha.
    const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor
    return /[";\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro
  }
  return `\uFEFF${[cabecalho, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`
}

export function baixarTexto(nome: string, conteudo: string, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
