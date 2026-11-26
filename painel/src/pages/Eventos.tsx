import { CalendarDays, ChevronsRight, MapPin, Megaphone, Plus, Send, Sparkles, Ticket, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Campo, Liga } from '@/components/Campo'
import { Drawer } from '@/components/Drawer'
import { Imagem } from '@/components/Imagem'
import { Page, PageHeader } from '@/components/Page'
import { Previa } from '@/components/Previa'
import { Chip, Empty, HoldButton, Skeleton, Switch } from '@/components/ui'
import { useTabela } from '@/hooks/useTabela'
import { post } from '@/lib/api'
import { useApp } from '@/lib/app'
import { dataBahia, deInput, paraInput } from '@/lib/bahia'
import { cn } from '@/lib/format'
import type { Evento, Lote, Promo } from '@/lib/types'

// No formulário, preços e números ficam como texto (o dono digita "60,50"); viram número ao salvar.
type LoteF = Omit<Lote, 'precos'> & { precos: string[] }
type PromoF = { texto: string; desconto: string; min_qtd: string; ate: string }
type Form = { id?: number; nome: string; data_evento: string; local: string; link_compra: string; imagem_url: string; ticketeira: string; ativo: boolean
  setores: string[]; lotes: LoteF[]; promos: PromoF[]; atracoes: string; drive_pasta: string }

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/\./g, '').replace(',', '.')))
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace('.', ','))
const dia = (iso?: string | null) => paraInput(iso).slice(0, 10)
const fimDoDia = (d: string) => (d ? `${d}T23:59:59-03:00` : null) // "vale até 30/11" = até o fim do dia
// Mesmo critério do bot (src/templates.js loteAtual): primeiro que não esgotou nem venceu.
const vigente = (lotes: { esgotado?: boolean; ate?: string | null }[]) => lotes.findIndex(l => !l.esgotado && (!l.ate || new Date(l.ate) > new Date()))

const vazio: Form = { nome: '', data_evento: '', local: '', link_compra: '', imagem_url: '', ticketeira: '', ativo: true, setores: [], lotes: [{ nome: '1º lote', precos: [''] }], promos: [], atracoes: '', drive_pasta: '' }

function paraForm(e: Evento): Form {
  const lotes: LoteF[] = e.lotes?.length ? e.lotes.map(l => ({ ...l, precos: l.precos.map(txt) })) : [{ nome: '', precos: [txt(e.preco)] }]
  return {
    id: e.id, nome: e.nome, data_evento: paraInput(e.data_evento), local: e.local ?? '', link_compra: e.link_compra ?? '', imagem_url: e.imagem_url ?? '',
    ticketeira: e.ticketeira ?? '', ativo: e.ativo, setores: e.setores ?? [], lotes, atracoes: e.atracoes ?? '', drive_pasta: e.drive_pasta ?? '',
    promos: (e.promos ?? []).map(p => ({ texto: p.texto, desconto: txt(p.desconto), min_qtd: txt(p.min_qtd), ate: dia(p.ate) })),
  }
}

function paraBanco(f: Form) {
  const lotes: Lote[] = f.lotes.map(l => ({ ...l, nome: l.nome.trim(), precos: l.precos.map(num) }))
  const atual = lotes[Math.max(0, vigente(lotes))]
  const promos: Promo[] = f.promos.filter(p => p.texto.trim()).map(p => ({ texto: p.texto.trim(), desconto: num(p.desconto), min_qtd: num(p.min_qtd), ate: fimDoDia(p.ate) }))
  return {
    nome: f.nome, data_evento: deInput(f.data_evento) ?? undefined, local: f.local, link_compra: f.link_compra, imagem_url: f.imagem_url || null, ticketeira: f.ticketeira,
    ativo: f.ativo, setores: f.setores, lotes, promos, atracoes: f.atracoes.trim() || null, drive_pasta: f.drive_pasta.trim() || null,
    preco: String(atual?.precos.find(p => p !== null) ?? 0), // coluna antiga (NocoDB, relatórios): preço de entrada do lote vigente
  }
}

function invalido(f: Form) {
  if (!f.nome || !f.data_evento) return 'Preencha nome e data.'
  if (f.setores.some(s => !s.trim())) return 'Setor sem nome.'
  if (f.lotes.some(l => l.precos.every(p => !p.trim()))) return 'Todo lote precisa de pelo menos um preço.'
  if (f.lotes.some(l => l.precos.some(p => p.trim() && !(Number(num(p)) >= 0)))) return 'Preço inválido (use só números, ex.: 60,50).'
  return null
}

export default function Eventos() {
  const { data, salvar, apagar } = useTabela<Evento>('eventos')
  const [form, setForm] = useState<Form | null>(null)
  const [divulgar, setDivulgar] = useState<Evento | null>(null)
  const [setorNovo, setSetorNovo] = useState('')
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => (f ? { ...f, [k]: v } : f))
  const setLote = (i: number, l: Partial<LoteF>) => setForm(f => f && { ...f, lotes: f.lotes.map((x, j) => (j === i ? { ...x, ...l } : x)) })
  const setPromo = (i: number, p: Partial<PromoF>) => setForm(f => f && { ...f, promos: f.promos.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  const addSetor = () => {
    const s = setorNovo.trim()
    if (!s || !form || form.setores.includes(s)) return
    // Evento sem setor tinha 1 preço por lote: ele vira o preço do primeiro setor.
    const tinha = form.setores.length
    setForm({ ...form, setores: [...form.setores, s], lotes: form.lotes.map(l => ({ ...l, precos: tinha ? [...l.precos, ''] : l.precos })) })
    setSetorNovo('')
  }
  const tirarSetor = (i: number) => form && setForm({ ...form, setores: form.setores.filter((_, j) => j !== i),
    lotes: form.lotes.map(l => ({ ...l, precos: form.setores.length === 1 ? [l.precos[0] ?? ''] : l.precos.filter((_, j) => j !== i) })) })
  const addLote = () => form && setForm({ ...form, lotes: [...form.lotes, { nome: `${form.lotes.length + 1}º lote`, precos: [...(form.lotes[form.lotes.length - 1]?.precos ?? [''])] }] })

  const gravar = async () => {
    if (!form || invalido(form)) return
    const r = await salvar(form.id ?? null, paraBanco(form) as unknown as Partial<Evento>, form.id ? 'Evento salvo' : 'Evento criado')
    if (r) setForm(null)
  }
  // "Esgotou": marca o lote vigente e já abre a divulgação do próximo.
  const virarLote = async (e: Evento) => {
    const lotes = e.lotes?.length ? e.lotes : [{ nome: '', precos: [Number(e.preco)] }]
    const i = vigente(lotes)
    if (i < 0) return
    const novos = lotes.map((l, j) => (j === i ? { ...l, esgotado: true } : l))
    const prox = novos[vigente(novos)]
    const r = await salvar(e.id, { lotes: novos } as Partial<Evento>, prox ? `Agora vale o ${prox.nome || 'próximo lote'}` : 'Evento esgotado: o bot passa para atendente')
    if (r && prox) setDivulgar({ ...e, ...r })
  }
  const loteVigente = form ? vigente(form.lotes) : -1
  const erroForm = form && invalido(form)

  return (
    <Page>
      <PageHeader title="Eventos" subtitle="O bot só fala de eventos ativos e cobra o preço do lote vigente de cada setor, com as promoções daqui." actions={<button className="btn-primary" onClick={() => setForm({ ...vazio })}><Plus className="size-4" />Novo evento</button>} />
      {!data ? <Skeleton className="h-64" /> : !data.length ? <div className="panel"><Empty icon={<Ticket className="size-5" />} titulo="Nenhum evento" texto="Cadastre o primeiro para o bot começar a vender." /></div> : (
        <ul className="grid gap-4 md:grid-cols-2">
          {data.map(e => (
            <li key={e.id} className={`panel flex flex-col overflow-hidden ${e.ativo ? '' : 'opacity-60'}`}>
              <div className="flex">
                {e.imagem_url && <img src={e.imagem_url} alt="" className="w-28 shrink-0 object-cover" />}
                <button className="min-w-0 flex-1 p-5 text-left" onClick={() => setForm(paraForm(e))}>
                  <p className="font-display text-xl leading-tight">{e.nome}</p>
                  <p className="mt-2 flex items-center gap-1.5 text-sm text-muted"><CalendarDays className="size-4" />{dataBahia(e.data_evento)}</p>
                  <p className="flex items-center gap-1.5 text-sm text-muted"><MapPin className="size-4" />{e.local || '—'}</p>
                  <p className="flex items-center gap-1.5 text-sm text-muted"><Ticket className="size-4" />{e.ticketeira || 'Ticketeira não cadastrada'}</p>
                  <p className="mt-2 font-semibold tabular">{e.preco_texto}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {e.preco_texto === 'esgotado' && <Chip tom="red" ponto>esgotado</Chip>}
                    {!!e.promos_ativas && <Chip tom="violet">{e.promos_ativas} promoç{e.promos_ativas > 1 ? 'ões' : 'ão'}</Chip>}
                    {!!e.setores?.length && <Chip>{e.setores.join(' · ')}</Chip>}
                  </div>
                </button>
                <div className="flex flex-col items-end justify-between p-4">
                  <Switch on={e.ativo} onChange={v => salvar(e.id, { ativo: v }, v ? 'Evento ativo no bot' : 'Evento escondido do bot')} label={`Evento ${e.nome} ativo`} size="sm" />
                  {!e.ativo && <Chip>inativo</Chip>}
                </div>
              </div>
              <div className="mt-auto flex gap-2 border-t border-border px-4 py-3">
                <button className="btn-quiet btn-sm" onClick={() => setDivulgar(e)}><Megaphone className="size-4" />Divulgar no grupo</button>
                {e.preco_texto !== 'esgotado' && (
                  <HoldButton className="btn-sm" label={`Esgotou o ${e.lote_atual || 'lote'}: virar para o próximo`} onConfirm={() => virarLote(e)}>
                    <ChevronsRight className="size-4" />Esgotou {e.lote_atual ? `o ${e.lote_atual.split(',')[0]}` : 'o lote'}
                  </HoldButton>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Drawer open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Editar evento' : 'Novo evento'} width={560}
        footer={<>
          <button className="btn-primary flex-1" onClick={gravar} disabled={!!erroForm} title={erroForm ?? undefined}>Salvar</button>
          {form?.id && <HoldButton label="Apagar evento" onConfirm={async () => { await apagar(form.id!); setForm(null) }}><Trash2 className="size-4" />Apagar</HoldButton>}
        </>}>
        {form && (
          <div className="space-y-5">
            <Campo rotulo="Nome"><input data-autofocus className="field" value={form.nome} onChange={e => set('nome', e.target.value)} /></Campo>
            <Campo rotulo="Data e hora (horário da Bahia)"><input type="datetime-local" className="field" value={form.data_evento} onChange={e => set('data_evento', e.target.value)} /></Campo>
            <Campo rotulo="Local"><input className="field" value={form.local} onChange={e => set('local', e.target.value)} /></Campo>
            <Campo rotulo="Atrações" dica="O bot conta para quem pergunta do evento, e a agenda usa em {atracoes}."><textarea className="field" rows={2} placeholder="Ex.: Fulano, Beltrano e DJ Ciclano" value={form.atracoes} onChange={e => set('atracoes', e.target.value)} /></Campo>

            <Secao titulo="Setores" dica="Sem setor, o ingresso é único. Com setores (Pista, VIP, Lounge…), o bot pergunta o setor antes da quantidade.">
              <div className="flex flex-wrap gap-1.5">
                {form.setores.map((s, i) => (
                  <span key={s} className="inline-flex items-center gap-1 rounded-full bg-surface-2 py-1 pl-3 pr-1 text-sm">{s}
                    <button type="button" className="rounded-full p-0.5 hover:bg-surface-3" aria-label={`Tirar setor ${s}`} onClick={() => tirarSetor(i)}><X className="size-3.5" /></button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input className="field" placeholder="Ex.: Pista" value={setorNovo} onChange={e => setSetorNovo(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSetor() } }} />
                <button type="button" className="btn-quiet" onClick={addSetor} disabled={!setorNovo.trim()}><Plus className="size-4" />Setor</button>
              </div>
            </Secao>

            <Secao titulo="Lotes" dica="O bot cobra o primeiro lote que não esgotou nem venceu. Preço vazio = setor fora daquele lote.">
              <div className="space-y-3">
                {form.lotes.map((l, i) => (
                  <div key={i} className={cn('rounded-xl border p-3', i === loteVigente ? 'border-brand' : 'border-border', l.esgotado && 'opacity-60')}>
                    <div className="flex items-center gap-2">
                      <input className="field flex-1" placeholder="Nome (ex.: 1º lote)" value={l.nome} onChange={e => setLote(i, { nome: e.target.value })} />
                      {i === loteVigente && <Chip tom="brand">vigente</Chip>}
                      {form.lotes.length > 1 && <button type="button" className="btn-ghost btn-sm" aria-label="Tirar lote" onClick={() => set('lotes', form.lotes.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(form.setores.length ? form.setores : ['Preço']).map((s, j) => (
                        <label key={s} className="block text-sm"><span className="text-muted">{s} (R$)</span>
                          <input className="field mt-1" inputMode="decimal" placeholder="—" value={l.precos[j] ?? ''} onChange={e => setLote(i, { precos: Object.assign([...l.precos], { [j]: e.target.value }) })} />
                        </label>
                      ))}
                      <label className="block text-sm"><span className="text-muted">Vale até (opcional)</span>
                        <input type="date" className="field mt-1" value={dia(l.ate)} onChange={e => setLote(i, { ate: fimDoDia(e.target.value) })} />
                      </label>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-4 text-sm">
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!l.sem_taxa} onChange={e => setLote(i, { sem_taxa: e.target.checked })} />Sem taxa</label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!l.esgotado} onChange={e => setLote(i, { esgotado: e.target.checked })} />Esgotado</label>
                    </div>
                  </div>
                ))}
                <button type="button" className="btn-quiet btn-sm" onClick={addLote}><Plus className="size-4" />Próximo lote</button>
              </div>
            </Secao>

            <Secao titulo="Promoções e descontos" dica="O bot mostra para quem for comprar. Com desconto, o total do Pix já sai com o desconto.">
              <div className="space-y-3">
                {form.promos.map((p, i) => (
                  <div key={i} className="rounded-xl border border-border p-3">
                    <div className="flex gap-2">
                      <input className="field flex-1" placeholder="Ex.: Comprando 3, ganha 10% de desconto" value={p.texto} onChange={e => setPromo(i, { texto: e.target.value })} />
                      <button type="button" className="btn-ghost btn-sm" aria-label="Tirar promoção" onClick={() => set('promos', form.promos.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
                      <label className="block"><span className="text-muted">Desconto %</span><input className="field mt-1" inputMode="decimal" placeholder="só aviso" value={p.desconto} onChange={e => setPromo(i, { desconto: e.target.value })} /></label>
                      <label className="block"><span className="text-muted">A partir de (ingressos)</span><input className="field mt-1" inputMode="numeric" placeholder="1" value={p.min_qtd} onChange={e => setPromo(i, { min_qtd: e.target.value })} /></label>
                      <label className="block"><span className="text-muted">Vale até</span><input type="date" className="field mt-1" value={p.ate} onChange={e => setPromo(i, { ate: e.target.value })} /></label>
                    </div>
                  </div>
                ))}
                <button type="button" className="btn-quiet btn-sm" onClick={() => set('promos', [...form.promos, { texto: '', desconto: '', min_qtd: '', ate: '' }])}><Plus className="size-4" />Promoção</button>
              </div>
            </Secao>

            <Campo rotulo="Ticketeira de origem" dica="Ex.: Ticketmaker, Ingresse, Sympla. O bot pede ao cliente o e-mail da conta dele nessa ticketeira, porque é lá que o ingresso cai."><input className="field" placeholder="Ticketmaker" value={form.ticketeira} onChange={e => set('ticketeira', e.target.value)} /></Campo>
            <Campo rotulo="Link oficial de compra" dica="É o que o bot manda quando o cliente escolhe pagar pelo link."><input type="url" className="field" value={form.link_compra} onChange={e => set('link_compra', e.target.value)} /></Campo>
            <Campo rotulo="Pasta do Google Drive" dica="Cole o link da pasta que a produtora compartilhou com a conta Google da BF. O botão “Do Drive” abre direto nela.">
              <input type="url" className="field" placeholder="https://drive.google.com/drive/folders/…" value={form.drive_pasta} onChange={e => set('drive_pasta', e.target.value)} />
            </Campo>
            <Imagem rotulo="Arte do evento" url={form.imagem_url} onChange={u => set('imagem_url', u)} pasta={form.drive_pasta} dica="Usada no grupo e no lembrete de story quando a mensagem não tem imagem própria." />
            <Liga rotulo="Ativo" dica="Desligado, o bot não oferece este evento." on={form.ativo} onChange={v => set('ativo', v)} />
            {erroForm && <p className="text-sm text-red-600">{erroForm}</p>}
          </div>
        )}
      </Drawer>

      <Divulgar evento={divulgar} onClose={() => setDivulgar(null)} />
    </Page>
  )
}

function Secao({ titulo, dica, children }: { titulo: string; dica: string; children: ReactNode }) {
  return (
    <section>
      <p className="text-sm font-medium">{titulo}</p>
      <p className="mb-2 text-[0.85rem] text-muted">{dica}</p>
      {children}
    </section>
  )
}

/** Foto (evento, computador ou Drive) + texto da IA com lote/promo/atrações → manda agora no grupo ou vira linha da agenda. */
function Divulgar({ evento, onClose }: { evento: Evento | null; onClose: () => void }) {
  const { toast, erro } = useApp()
  const [estado, setEstado] = useState({ imagem_url: '', texto: '', horario: '' })
  const [ocupado, setOcupado] = useState('')
  const gerar = async (imagem_url: string) => {
    if (!evento) return
    setOcupado('A IA está escrevendo…')
    try {
      const r = await post<{ texto: string }>('/legenda', { imagem_url, evento_id: evento.id })
      setEstado(s => ({ ...s, texto: r.texto }))
    } catch (e) { erro(e, 'Não consegui gerar o texto') } finally { setOcupado('') }
  }
  // Abriu: começa com a arte do evento e já pede o texto à IA.
  useEffect(() => {
    if (!evento) return
    setEstado({ imagem_url: evento.imagem_url ?? '', texto: '', horario: '' })
    gerar(evento.imagem_url ?? '')
  }, [evento?.id])
  const fechar = onClose
  const enviar = async () => {
    setOcupado('Enviando no grupo…')
    try {
      await post('/divulgar', { evento_id: evento!.id, texto: estado.texto, imagem_url: estado.imagem_url })
      toast('Enviado no grupo')
      fechar()
    } catch (e) { erro(e, 'Não consegui enviar') } finally { setOcupado('') }
  }
  const agendar = async () => {
    try {
      await post('/t/agenda', { horario: estado.horario, texto: estado.texto, imagem_url: estado.imagem_url || null, evento_id: evento!.id, enviar_grupo: true, lembrete_story: false, ativo: true })
      toast('Linha criada na agenda', `Todo dia às ${estado.horario}. Ajuste os dias em Agenda.`)
      fechar()
    } catch (e) { erro(e, 'Não consegui agendar') }
  }
  return (
    <Drawer open={!!evento} onClose={fechar} title="Divulgar no grupo" subtitle={evento?.nome} width={500}
      footer={<button className="btn-primary flex-1" onClick={enviar} disabled={!estado.texto.trim() || !!ocupado}><Send className="size-4" />Enviar agora no grupo</button>}>
      {evento && (
        <div className="space-y-4">
          <Imagem url={estado.imagem_url} pasta={evento.drive_pasta} ocupado={ocupado || undefined}
            onChange={(u, nova) => { setEstado(s => ({ ...s, imagem_url: u })); if (nova) gerar(u) }} />
          <Campo rotulo="Texto" dica="A IA usa o lote, as promoções e as atrações do cadastro. {preco}, {lote}, {promo}… são trocados na hora do envio.">
            <textarea className="field" rows={6} value={estado.texto} onChange={e => setEstado(s => ({ ...s, texto: e.target.value }))} />
          </Campo>
          <button type="button" className="btn-quiet btn-sm" disabled={!!ocupado} onClick={() => gerar(estado.imagem_url)}><Sparkles className="size-4" />Gerar outro texto</button>
          <Previa texto={estado.texto} evento_id={evento.id} />
          <div className="flex items-end gap-2 rounded-xl bg-surface-2 p-3">
            <Campo rotulo="Ou repetir todo dia às"><input type="time" className="field w-36" value={estado.horario} onChange={e => setEstado(s => ({ ...s, horario: e.target.value }))} /></Campo>
            <button type="button" className="btn-quiet" disabled={!estado.horario || !estado.texto.trim()} onClick={agendar}>Salvar na agenda</button>
          </div>
        </div>
      )}
    </Drawer>
  )
}
