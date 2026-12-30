import { CircleAlert, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { ErroServico } from '../servicos'

export function Vazio({ titulo, children, acao }: { titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return <div className="vazio"><h2>{titulo}</h2>{children && <p>{children}</p>}{acao}</div>
}

export function Falha({ erro, tentar, voltar }: { erro: ErroServico; tentar: () => void; voltar?: { para: string; rotulo: string } }) {
  return (
    <div className="aviso aviso--erro" role="alert">
      <CircleAlert size={20} aria-hidden />
      <div className="pilha pilha--curta">
        <p>{erro.message}</p>
        <div className="linha">
          {erro.status !== 404 && <button type="button" className="botao botao--pequeno" onClick={tentar}><RotateCw size={16} aria-hidden />Tentar de novo</button>}
          {voltar && <Link className="botao botao--pequeno" to={voltar.para}>{voltar.rotulo}</Link>}
        </div>
      </div>
    </div>
  )
}

export function Esqueleto({ alturas = [40, 40, 40, 40, 40] }: { alturas?: number[] }) {
  return (
    <div className="pilha pilha--curta" role="status">
      <span className="so-leitor">Carregando</span>
      {alturas.map((h, i) => <span key={i} className="esqueleto" style={{ height: h }} />)}
    </div>
  )
}
