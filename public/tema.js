// Aplica o tema antes da primeira pintura, para a tela não piscar.
(function () {
  var escolha = null
  try { escolha = localStorage.getItem('gestao:tema') } catch (e) { /* armazenamento bloqueado: segue o sistema */ }
  var escuro = escolha === 'escuro' || (escolha !== 'claro' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro'
})()
