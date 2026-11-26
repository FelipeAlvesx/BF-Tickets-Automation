import { TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { post } from '@/lib/api'

// Mesmas variáveis de src/templates.js (varsEvento).
const VARIAVEIS = ['nome', 'evento', 'data', 'local', 'link', 'preco', 'lote', 'promo', 'atracoes', 'extras', 'ticketeira']

/** O que pode sair errado no grupo, antes de salvar: variável escrita errado ou sem evento para preencher. */
export function avisosTexto(texto: string, evento_id: number | null) {
  const usadas = [...texto.matchAll(/\{([^{}\s]+)\}/g)].map(m => m[1])
  const erradas = [...new Set(usadas.filter(v => !VARIAVEIS.includes(v)))]
  const avisos = erradas.map(v => `{${v}} não existe e vai aparecer escrito assim no grupo. Use: ${VARIAVEIS.slice(0, 9).map(x => `{${x}}`).join(' ')}`)
  if (!evento_id && usadas.some(v => VARIAVEIS.includes(v))) avisos.push('O texto usa variáveis, mas nenhum evento foi escolhido: elas vão sair vazias.')
  return avisos
}

/** Como o texto chega no grupo hoje: variáveis trocadas pelo cadastro (lote vigente, promo, atrações). */
export function Previa({ texto, evento_id }: { texto: string; evento_id: number | null }) {
  const [final, setFinal] = useState('')
  useEffect(() => {
    if (!evento_id || !/\{\w+\}/.test(texto)) return setFinal('')
    const t = setTimeout(() => post<{ texto: string }>('/previa', { texto, evento_id }).then(r => setFinal(r.texto), () => setFinal('')), 400)
    return () => clearTimeout(t)
  }, [texto, evento_id])
  const avisos = avisosTexto(texto, evento_id)
  return (
    <>
      {avisos.map(a => <p key={a} className="flex gap-2 rounded-xl bg-amber/10 px-4 py-2.5 text-sm text-amber"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{a}</p>)}
      {final && (
        <div className="rounded-xl bg-surface-2 px-4 py-3">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Como chega no grupo hoje</p>
          <p className="whitespace-pre-wrap text-sm">{final}</p>
        </div>
      )}
    </>
  )
}
