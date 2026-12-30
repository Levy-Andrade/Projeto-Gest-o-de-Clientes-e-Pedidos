import { Link } from 'react-router'
import { useTitulo } from '../aplicacao/useDados'
import { Vazio } from '../pecas/Estados'

export function NaoAchei() {
  useTitulo('Página não encontrada')
  return <Vazio titulo="Esta página não existe" acao={<Link to="/" className="botao botao--principal">Ir para o painel</Link>}>O endereço pode ter mudado ou sido digitado errado.</Vazio>
}
