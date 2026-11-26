// Seletor oficial do Google Drive, todo no navegador: o dono entra com a conta Google da BF, escolhe a foto
// e o painel baixa o arquivo com o token da sessão (escopo drive.file: só o que ele escolheu). Nada fica no servidor.
import { api } from './api'

type Google = { client_id: string; api_key: string; app_id: string }
declare const google: any, gapi: any

const script = (src: string) => new Promise<void>((ok, falha) => {
  if (document.querySelector(`script[src="${src}"]`)) return ok()
  document.head.append(Object.assign(document.createElement('script'), { src, onload: () => ok(), onerror: () => falha(new Error('Não consegui carregar o Google. Confira a internet.')) }))
})

let cfg: Promise<Google | null> | null = null
export const googleConfig = () => (cfg ??= api<Google | null>('/google').then(c => (c?.client_id ? c : null), () => null))

let token: { valor: string; ate: number } | null = null

async function pegarToken(c: Google) {
  if (token && token.ate > Date.now()) return token.valor
  await script('https://accounts.google.com/gsi/client')
  return new Promise<string>((ok, falha) => {
    google.accounts.oauth2.initTokenClient({
      client_id: c.client_id,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (r: { error?: string; access_token: string; expires_in: number }) => {
        if (r.error) return falha(new Error('O Google não liberou o acesso ao Drive.'))
        token = { valor: r.access_token, ate: Date.now() + (r.expires_in - 60) * 1000 }
        ok(r.access_token)
      },
      error_callback: () => falha(new Error('Login do Google cancelado.')),
    }).requestAccessToken({ prompt: token ? '' : 'consent' })
  })
}

// "https://drive.google.com/drive/folders/<id>?usp=sharing" -> <id>
export const pastaId = (link?: string | null) => link?.match(/folders\/([\w-]+)/)?.[1] ?? link?.match(/[?&]id=([\w-]+)/)?.[1] ?? null

/** Abre o seletor (na pasta do evento, se tiver) e devolve a foto escolhida, ou null se fechou. */
export async function fotoDoDrive(pasta?: string | null): Promise<File | null> {
  const c = await googleConfig()
  if (!c) throw new Error('Drive não configurado. Veja docs/SETUP.md (Google Drive).')
  const [valor] = await Promise.all([pegarToken(c), script('https://apis.google.com/js/api.js').then(() => new Promise(ok => gapi.load('picker', ok)))])
  const P = google.picker
  const view = new P.DocsView(P.ViewId.DOCS_IMAGES).setIncludeFolders(true).setMode(P.DocsViewMode.GRID)
  const id = pastaId(pasta)
  if (id) view.setParent(id)
  const doc = await new Promise<{ id: string; name: string; mimeType: string } | null>(ok => {
    new P.PickerBuilder().addView(view).addView(new P.DocsView(P.ViewId.DOCS_IMAGES).setOwnedByMe(false))
      .setOAuthToken(valor).setDeveloperKey(c.api_key).setAppId(c.app_id).setLocale('pt-BR').setTitle('Escolha a foto')
      .setCallback((d: Record<string, unknown>) => {
        if (d[P.Response.ACTION] === P.Action.PICKED) ok((d[P.Response.DOCUMENTS] as { id: string; name: string; mimeType: string }[])[0])
        else if (d[P.Response.ACTION] === P.Action.CANCEL) ok(null)
      }).build().setVisible(true)
  })
  if (!doc) return null
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${doc.id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${valor}` } })
  if (!r.ok) throw new Error(`O Drive não entregou a foto (${r.status}).`)
  return new File([await r.blob()], doc.name, { type: doc.mimeType })
}
