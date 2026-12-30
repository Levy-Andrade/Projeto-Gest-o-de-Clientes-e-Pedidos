import { Search, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Foto } from '../pecas/Foto'
import { SeloStatus } from '../pecas/Selos'
import { servicos } from '../servicos'
import { formatarMoeda, simplificar } from '../uteis/formato'
import { useAtraso, useDados } from './useDados'

interface Achado { id: string; grupo: string; para: string; texto: string; lado?: ReactNode; frente?: ReactNode }

export function BuscaGlobal({ aoFechar, telas }: { aoFechar: () => void; telas: { para: string; nome: string; Icone: LucideIcon }[] }) {
  const [texto, setTexto] = useState('')
  const [marcado, setMarcado] = useState(0)
  const caixa = useRef<HTMLDialogElement>(null)
  const ir = useNavigate()
  const busca = useAtraso(texto.trim(), 160)
  const { dados, erro } = useDados(`busca:${busca}`, async () => {
    if (busca.length < 2) return null
    const f = { busca, porPagina: 5 }
    const [pedidos, clientes, produtos] = await Promise.all([servicos.pedidos.listar(f), servicos.clientes.listar(f), servicos.produtos.listar(f)])
    return { pedidos: pedidos.itens, clientes: clientes.itens, produtos: produtos.itens }
  })

  useEffect(() => {
    const d = caixa.current
    const antes = document.activeElement
    d?.showModal()
    return () => { d?.close(); if (antes instanceof HTMLElement && antes.isConnected) antes.focus() }
  }, [])

  const achados: Achado[] = [
    ...(dados?.pedidos ?? []).map((p) => ({ id: `p${p.id}`, grupo: 'Pedidos', para: `/pedidos/${p.id}`, texto: `${p.codigo}, ${p.cliente.nome}`, lado: <SeloStatus status={p.status} /> })),
    ...(dados?.clientes ?? []).map((c) => ({ id: `c${c.id}`, grupo: 'Clientes', para: `/clientes/${c.id}`, texto: c.nome, lado: <span className="pequeno texto-3">{c.endereco?.cidade ?? ''}</span> })),
    ...(dados?.produtos ?? []).map((p) => ({ id: `r${p.id}`, grupo: 'Produtos', para: `/produtos/${p.id}`, texto: p.nome, frente: <Foto src={p.cores[0]?.imagens[0]} largura={30} />, lado: <span className="pequeno texto-3">{formatarMoeda(p.preco)}</span> })),
    ...[...telas, { para: '/pedidos/novo', nome: 'Novo pedido', Icone: Search }, { para: '/produtos/novo', nome: 'Novo produto', Icone: Search }]
      .filter((t) => !texto.trim() || simplificar(t.nome).includes(simplificar(texto)))
      .map((t) => ({ id: `t${t.para}`, grupo: 'Telas', para: t.para, texto: t.nome })),
  ]
  const atual = Math.min(marcado, Math.max(0, achados.length - 1))

  const abrir = (a: Achado | undefined) => { if (a) { aoFechar(); void ir(a.para) } }
  const tecla = (e: KeyboardEvent) => {
    const passo = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (passo && achados.length) {
      e.preventDefault()
      const proximo = (atual + passo + achados.length) % achados.length
      setMarcado(proximo)
      document.getElementById(`busca-${achados[proximo]?.id}`)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') { e.preventDefault(); abrir(achados[atual]) }
  }

  return (
    <dialog ref={caixa} className="busca" aria-label="Busca" onCancel={(e) => { e.preventDefault(); aoFechar() }}>
      <div className="busca__campo">
        <Search size={20} aria-hidden />
        <input
          autoFocus role="combobox" aria-expanded aria-controls="busca-lista" aria-autocomplete="list" autoComplete="off" spellCheck={false}
          aria-activedescendant={achados[atual] ? `busca-${achados[atual].id}` : undefined}
          aria-label="O que você procura" placeholder="Código, nome, SKU ou tela" value={texto}
          onChange={(e) => { setTexto(e.target.value); setMarcado(0) }} onKeyDown={tecla}
        />
        <button type="button" className="botao-icone" aria-label="Fechar busca" onClick={aoFechar}><X size={20} aria-hidden /></button>
      </div>
      <div className="busca__lista" id="busca-lista" role="listbox" aria-label="Resultados">
        {achados.map((a, i) => (
          <div key={a.id} role="presentation">
            {achados[i - 1]?.grupo !== a.grupo && <div className="busca__grupo" role="presentation">{a.grupo}</div>}
            {/* O teclado é tratado no campo, que mantém o foco (padrão combobox). */}
            <div id={`busca-${a.id}`} className="busca__item" role="option" tabIndex={-1} aria-selected={i === atual} onPointerMove={() => setMarcado(i)} onClick={() => abrir(a)} onKeyDown={tecla}>
              {a.frente}<span className="elipse">{a.texto}</span>{a.lado}
            </div>
          </div>
        ))}
        {erro && <p className="busca__grupo">{erro.message}</p>}
        {achados.length === 0 && !erro && <p className="busca__grupo">Nada encontrado com "{texto}". Tente o código do pedido ou parte do nome.</p>}
      </div>
    </dialog>
  )
}
