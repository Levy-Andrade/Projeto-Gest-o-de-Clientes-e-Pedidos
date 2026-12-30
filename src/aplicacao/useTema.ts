import { useEffect, useState } from 'react'

export type EscolhaTema = 'sistema' | 'claro' | 'escuro'
const CHAVE = 'gestao:tema'
const TROCOU = 'gestao:trocou-tema'

function ler(): EscolhaTema {
  try {
    const v = localStorage.getItem(CHAVE)
    return v === 'claro' || v === 'escuro' ? v : 'sistema'
  } catch { return 'sistema' }
}

export function useTema(): [EscolhaTema, (t: EscolhaTema) => void] {
  const [escolha, setEscolha] = useState(ler)
  useEffect(() => {
    const sistema = window.matchMedia('(prefers-color-scheme: dark)')
    const aplicar = () => { document.documentElement.dataset.tema = escolha === 'sistema' ? (sistema.matches ? 'escuro' : 'claro') : escolha }
    const outra = () => setEscolha(ler())
    aplicar()
    sistema.addEventListener('change', aplicar)
    window.addEventListener(TROCOU, outra)
    return () => {
      sistema.removeEventListener('change', aplicar)
      window.removeEventListener(TROCOU, outra)
    }
  }, [escolha])
  return [escolha, (t) => {
    try { if (t === 'sistema') localStorage.removeItem(CHAVE); else localStorage.setItem(CHAVE, t) } catch { /* sem armazenamento: vale só nesta visita */ }
    setEscolha(t)
    window.dispatchEvent(new Event(TROCOU))
  }]
}
