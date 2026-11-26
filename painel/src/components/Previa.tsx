import { useEffect, useState } from 'react'
import { post } from '@/lib/api'

/** Como o texto chega no grupo hoje: variáveis trocadas pelo cadastro (lote vigente, promo, atrações). */
export function Previa({ texto, evento_id }: { texto: string; evento_id: number | null }) {
  const [final, setFinal] = useState('')
  useEffect(() => {
    if (!evento_id || !/\{\w+\}/.test(texto)) return setFinal('')
    const t = setTimeout(() => post<{ texto: string }>('/previa', { texto, evento_id }).then(r => setFinal(r.texto), () => setFinal('')), 400)
    return () => clearTimeout(t)
  }, [texto, evento_id])
  if (!final) return null
  return (
    <div className="rounded-xl bg-surface-2 px-4 py-3">
      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Como chega no grupo hoje</p>
      <p className="whitespace-pre-wrap text-sm">{final}</p>
    </div>
  )
}
