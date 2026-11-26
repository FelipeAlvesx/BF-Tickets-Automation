import { HardDrive, ImagePlus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Spinner } from './ui'
import { post } from '@/lib/api'
import { useApp } from '@/lib/app'
import { fotoDoDrive, googleConfig } from '@/lib/drive'
import { cn } from '@/lib/format'

// Reduz no navegador (máx. 1600 px, JPEG): sobe rápido, o WhatsApp recomprime nesse tamanho e a IA lê mais barato.
async function jpeg(arq: File) {
  const bmp = await createImageBitmap(arq).catch(() => { throw new Error('Não consegui abrir essa imagem. Use JPG, PNG ou WebP.') })
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) })
  const g = c.getContext('2d')!
  g.fillStyle = '#fff' // PNG transparente não vira fundo preto
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85).split(',')[1]
}

/**
 * Foto de evento/mensagem: do computador (clique ou arraste), do Google Drive (pasta do evento) ou link.
 * onChange(url, nova): nova = acabou de subir (a Agenda usa para gerar o texto com IA).
 */
export function Imagem({ url, onChange, pasta, rotulo = 'Imagem', dica, acoes, ocupado: fora }: {
  url: string; onChange: (url: string, nova: boolean) => void; pasta?: string | null; rotulo?: string; dica?: string; acoes?: ReactNode; ocupado?: string
}) {
  const { erro } = useApp()
  const [ocupado, setOcupado] = useState(false)
  const [drive, setDrive] = useState(false)
  // O link só vale ao colar, Enter ou sair do campo: letra a letra, "h" já virava uma imagem quebrada.
  const [link, setLink] = useState('')
  const usarLink = (v: string) => { setLink(''); if (v.trim()) onChange(v.trim(), false) }
  useEffect(() => { googleConfig().then(c => setDrive(!!c)) }, [])
  const subir = async (arq?: File | null) => {
    if (!arq) return
    setOcupado(true)
    try {
      const { url } = await post<{ url: string }>('/imagens', { base64: await jpeg(arq) })
      onChange(url, true)
    } catch (e) { erro(e, 'Não consegui enviar a imagem') } finally { setOcupado(false) }
  }
  const doDrive = async () => {
    try { await subir(await fotoDoDrive(pasta)) } catch (e) { erro(e, 'Drive') }
  }
  const trava = ocupado || !!fora
  const escolher = <input type="file" accept="image/*" className="sr-only" onChange={e => { subir(e.target.files?.[0]); e.target.value = '' }} />
  const botaoDrive = drive && <button type="button" className="btn-quiet btn-sm" disabled={trava} onClick={doDrive}><HardDrive className="size-4" />Do Drive</button>
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{rotulo}</p>
      {url ? (
        <div className="flex items-start gap-3">
          <img src={url} alt="" className="size-28 shrink-0 rounded-xl bg-surface-2 object-cover"
            onError={() => { erro(new Error('Use o envio do computador ou um link direto de imagem (JPG/PNG). Link de página, Instagram ou Drive não serve.'), 'Esse link não abre como imagem'); onChange('', false) }} />
          <div className="flex flex-col items-start gap-2">
            {acoes}
            <label className={cn('btn-quiet btn-sm cursor-pointer', trava && 'pointer-events-none opacity-50')}><ImagePlus className="size-4" />Trocar{escolher}</label>
            {botaoDrive}
            <button type="button" className="btn-ghost btn-sm" disabled={trava} onClick={() => onChange('', false)}>Remover</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); subir(e.dataTransfer.files[0]) }}
              className={cn('flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted hover:bg-surface-2', trava && 'pointer-events-none opacity-50')}>
              <ImagePlus className="size-5" />
              <span className="font-medium text-foreground">Do computador</span>
              <span>Clique ou arraste a foto aqui.</span>
              {escolher}
            </label>
            {drive && (
              <button type="button" disabled={trava} onClick={doDrive}
                className="flex flex-1 flex-col items-center gap-1 rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted hover:bg-surface-2 disabled:opacity-50">
                <HardDrive className="size-5" />
                <span className="font-medium text-foreground">Do Google Drive</span>
                <span>{pasta ? 'Abre na pasta do evento.' : 'Fotos enviadas pela produtora.'}</span>
              </button>
            )}
          </div>
          <input type="url" className="field mt-2" placeholder="ou cole o link da imagem" value={link} onChange={e => setLink(e.target.value)}
            onPaste={e => { e.preventDefault(); usarLink(e.clipboardData.getData('text')) }} onBlur={() => usarLink(link)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); usarLink(link) } }} />
        </>
      )}
      {dica && <p className="mt-1 text-[0.85rem] text-muted">{dica}</p>}
      {(ocupado || fora) && <p className="mt-2 flex items-center gap-2 text-sm text-muted" aria-live="polite"><Spinner />{ocupado ? 'Enviando a imagem…' : fora}</p>}
    </div>
  )
}
