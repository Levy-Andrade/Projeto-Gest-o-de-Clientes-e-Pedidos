import { ImageOff } from 'lucide-react'
import { useState } from 'react'

/** Foto com espaço reservado. Sem arquivo, mostra um símbolo no mesmo lugar, sem quebrar a tela. */
export function Foto({ src, alt = '', largura = 48, className = '' }: { src: string | undefined; alt?: string; largura?: number | string; className?: string }) {
  const [falhou, setFalhou] = useState<string | null>(null)
  const temFoto = !!src && falhou !== src
  return (
    <span className={`foto ${className}`} style={{ width: largura, aspectRatio: '4 / 5' }}>
      {temFoto
        ? <img src={src} alt={alt} width={400} height={500} loading="lazy" decoding="async" onError={() => setFalhou(src)} />
        : <><ImageOff size={18} aria-hidden />{alt && <span className="so-leitor">{alt}, sem foto</span>}</>}
    </span>
  )
}
