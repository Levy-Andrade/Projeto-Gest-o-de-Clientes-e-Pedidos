import { useState, type FormEvent } from 'react'
import { useAvisos } from '../aplicacao/avisos'
import { avisarMudanca, textoDoErro } from '../aplicacao/useDados'
import { Campo } from '../pecas/Campo'
import { Dialogo } from '../pecas/Dialogo'
import { servicos } from '../servicos'
import { plural } from '../uteis/formato'

/** Soma unidades ao estoque, com desfazer. */
export function Repor({ sku, nome, estoque }: { sku: string; nome: string; estoque: number }) {
  const [aberto, setAberto] = useState(false)
  const [quanto, setQuanto] = useState('10')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const avisar = useAvisos()
  const n = /^\d{1,4}$/.test(quanto) ? Number(quanto) : 0

  const gravar = async (valor: number) => { await servicos.produtos.mudarEstoque(sku, valor); avisarMudanca() }
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (n < 1) { setErro('Escreva um número de 1 a 9999.'); return }
    setOcupado(true)
    try {
      await gravar(estoque + n)
      setAberto(false)
      avisar({
        texto: `${nome}: agora com ${plural(estoque + n, 'unidade', 'unidades')}.`,
        acao: { rotulo: 'Desfazer', fazer: () => { gravar(estoque).catch((x: unknown) => avisar({ tipo: 'erro', texto: textoDoErro(x) })) } },
      })
    } catch (x) { setErro(textoDoErro(x)) } finally { setOcupado(false) }
  }
  return (
    <>
      <button type="button" className="botao botao--pequeno" aria-label={`Repor ${nome}`} onClick={() => { setErro(''); setAberto(true) }}>Repor</button>
      {aberto && (
        <Dialogo titulo="Repor estoque" aoFechar={() => setAberto(false)}>
          <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
            <p className="texto-2">{nome}. Hoje há {plural(estoque, 'unidade', 'unidades')}.</p>
            <Campo rotulo="Quantas chegaram" erro={erro} dica={n > 0 ? `Vai ficar com ${estoque + n}.` : undefined}>{(l) => (
              <input {...l} className="entrada" inputMode="numeric" autoFocus value={quanto} onChange={(e) => { setQuanto(e.target.value.replace(/\D/g, '')); setErro('') }} onFocus={(e) => e.target.select()} />
            )}</Campo>
            <div className="dialogo__acoes">
              <button type="button" className="botao" onClick={() => setAberto(false)}>Voltar</button>
              <button className="botao botao--principal" disabled={ocupado}>Somar ao estoque</button>
            </div>
          </form>
        </Dialogo>
      )}
    </>
  )
}
