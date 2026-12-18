// API + arquivos do painel (uma porta, Node puro + pg). Tudo atrás de Basic Auth, menos /saude, /img/
// /meta/instagram (webhook da Meta, protegido pela assinatura do app) e /pagamento/infinitepay/<segredo>.
// Lê o Postgres direto; aprovar/recusar passa pelo n8n (05-admin) para avisar o cliente com o mesmo texto do bot.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import pg from 'pg';
import { tabela, sqlInserir, sqlAtualizar, sqlApagar, autorizado } from './crud.mjs';
import { pedidoLegenda, lerLegenda } from './legenda.mjs';
import { assinaturaValida, desafio, eventosInstagram } from './meta.mjs';
// Mesmas regras de preço/lote/promo do bot (src/ da raiz; na imagem fica em /src).
import { render, varsEvento, precoTexto, loteAtual, nomeLote, promosAtivas, TEXTOS_PADRAO } from '../../src/templates.js';
import { TEXTOS_ANTERIORES } from '../../src/textos_anteriores.js';
import { chaveIdInstagram } from '../../src/canais.js';

const E = process.env;
const INST = E.EVOLUTION_INSTANCE;
const DIST = join(import.meta.dirname, '..', 'dist');
const db = new pg.Pool({ connectionString: E.DATABASE_URL, max: 5 });
const q = async (text, values) => (await db.query(text, values)).rows;
const HOJE = "(date_trunc('day', now() at time zone 'America/Bahia') at time zone 'America/Bahia')";
const ABERTOS = "('aguardando_comprovante','coletando_dados','aguardando_validacao')";

const erro = (status, message) => Object.assign(new Error(message), { status });

// ── Evolution ──
async function evo(method, path, body) {
  let r;
  try {
    r = await fetch(`${E.EVOLUTION_URL}${path}`, {
      method, headers: { apikey: E.EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw erro(503, 'A Evolution (WhatsApp) não respondeu. Confira se o container está de pé.');
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw erro(r.status === 404 ? 404 : 502, data?.response?.message?.toString?.() || data?.message || `Evolution respondeu ${r.status}`);
  return data;
}
const WEBHOOK = { enabled: true, url: E.EVOLUTION_WEBHOOK, byEvents: false, base64: true, events: ['MESSAGES_UPSERT'] };

async function whatsapp() {
  const grupo = (await q("select valor from app.config where chave='grupo_jid'"))[0]?.valor || '';
  let inst;
  try {
    inst = (await evo('GET', `/instance/fetchInstances?instanceName=${INST}`))?.[0];
  } catch (e) {
    if (e.status === 503) return { estado: 'offline', instancia: INST, grupo_jid: grupo };
    if (e.status !== 404) throw e;
  }
  if (!inst) return { estado: 'missing', instancia: INST, grupo_jid: grupo };
  const [st, wh] = await Promise.all([
    evo('GET', `/instance/connectionState/${INST}`).catch(() => null),
    evo('GET', `/webhook/find/${INST}`).catch(() => null),
  ]);
  return {
    estado: st?.instance?.state ?? inst.connectionStatus ?? 'close',
    instancia: INST,
    numero: inst.ownerJid ? String(inst.ownerJid).split('@')[0] : null,
    nome: inst.profileName ?? null,
    foto: inst.profilePicUrl ?? null,
    webhook: { url: wh?.url ?? null, ok: !!wh?.enabled && wh?.url === E.EVOLUTION_WEBHOOK },
    grupo_jid: grupo,
  };
}

async function conectar() {
  const atual = await whatsapp();
  if (atual.estado === 'offline') throw erro(503, 'A Evolution não está de pé.');
  if (atual.estado === 'missing') {
    const r = await evo('POST', '/instance/create', { instanceName: INST, integration: 'WHATSAPP-BAILEYS', qrcode: true, webhook: WEBHOOK });
    return { ...(await whatsapp()), qr: r?.qrcode?.base64 ?? null };
  }
  await evo('POST', `/webhook/set/${INST}`, { webhook: WEBHOOK });
  const r = await evo('GET', `/instance/connect/${INST}`);
  return { ...(await whatsapp()), qr: r?.base64 ?? null };
}

// ── mensagens manuais (atendente) ──
async function enviarManual(canal, contato, texto) {
  if (canal === 'whatsapp') await evo('POST', `/message/sendText/${INST}`, { number: contato, text: texto });
  else {
    // Instagram pela API oficial (o ManyChat saiu). O id do contato é o do Instagram (IGSID).
    if (!E.IG_ACCESS_TOKEN || !E.IG_USER_ID) throw erro(400, 'Falta IG_ACCESS_TOKEN/IG_USER_ID no .env para responder no Instagram.');
    const r = await fetch(`${E.GRAPH_URL}/${E.IG_USER_ID}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${E.IG_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: contato }, message: { text: texto.slice(0, 1000) } }), signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !j.message_id) {
      const fora = j.error?.error_subcode === 2534022;
      throw erro(502, fora ? 'Passou de 24 h da última mensagem do cliente: responda pelo app do Instagram.' : `O Instagram recusou: ${j.error?.message ?? 'sem resposta'}`);
    }
    await q('insert into app.mensagens_enviadas (id) values ($1) on conflict do nothing', [chaveIdInstagram(j.message_id)]);
  }
  // A Evolution não devolve o que a API envia como fromMe: o painel mesmo registra e pausa o bot.
  await q(`with h as (insert into app.historico (canal, contato_id, direcao, texto) values ($1, $2, 'humano', $3))
    insert into app.conversas (canal, contato_id, estado, pausado_ate) values ($1, $2, 'humano', now() + make_interval(hours => $4))
    on conflict (canal, contato_id) do update set estado = 'humano', pausado_ate = excluded.pausado_ate, atualizado_em = now()`,
  [canal, contato, texto, await horasPausa()]);
}
const horasPausa = async () => Number((await q("select valor from app.config where chave='pausa_humano_horas'"))[0]?.valor) || 12;

async function comandoAdmin(texto) {
  let r;
  try {
    r = await fetch(`${E.N8N_URL}/webhook/painel-admin`, {
      method: 'POST', headers: { 'x-painel-token': E.PAINEL_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto }), signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw erro(503, 'O n8n não respondeu. Os workflows estão importados e publicados (make import)?');
  }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw erro(502, `O n8n respondeu ${r.status}. Rode make import.`);
  if (!j.ok) throw erro(400, j.texto);
  return j;
}

// ── imagens da agenda ──
// Ficam no Postgres (já está no backup) e saem em /img/<uuid>.jpg sem login: a Evolution busca pela rede
// interna (http://painel.interno:8080) e o id não é adivinhável. A arte vai para um grupo, não é dado sensível.
const IMG = /^\/img\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$/;

async function servirImagem(id, res) {
  try {
    const [r] = await q('select dados from app.imagens where id=$1', [id]);
    if (!r) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' }).end(r.dados);
  } catch (e) {
    console.error('img', e);
    res.writeHead(500).end();
  }
}

async function salvarImagem(b) {
  const dados = Buffer.from(String(b.base64 ?? ''), 'base64');
  if (dados.length < 4 || dados[0] !== 0xff || dados[1] !== 0xd8) throw erro(400, 'A imagem precisa chegar em JPG.');
  if (dados.length > 5e6) throw erro(413, 'Imagem grande demais (máx. 5 MB).');
  // Faxina: imagem enviada e nunca salva numa linha (drawer cancelado) some depois de 1 dia.
  await q(`delete from app.imagens i where criado_em < now() - interval '1 day'
    and not exists (select 1 from app.agenda a where a.imagem_url = '/img/' || i.id || '.jpg')
    and not exists (select 1 from app.eventos e where e.imagem_url = '/img/' || i.id || '.jpg')`);
  const [r] = await q('insert into app.imagens (dados) values ($1) returning id', [dados]);
  return { url: `/img/${r.id}.jpg` };
}

// OpenAI por fetch, com a mesma chave do bot (OPENAI_API_KEY).
async function chamarIA(corpo) {
  let r;
  try {
    r = await fetch(`${E.OPENAI_BASE_URL || 'https://api.openai.com'}/v1/chat/completions`, {
      method: 'POST', headers: { Authorization: `Bearer ${E.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo), signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw erro(502, 'A IA não respondeu. Tente de novo.');
  }
  const j = await r.json().catch(() => null);
  if (r.ok) return j;
  // A mensagem da OpenAI para chave errada repete um pedaço dela: não mostra.
  const motivo = r.status === 401 ? 'a OPENAI_API_KEY não é válida'
    : j?.error?.code === 'insufficient_quota' ? 'acabou o crédito na conta da OpenAI (Billing)'
    : j?.error?.message ?? 'sem detalhe';
  throw erro(502, `A IA recusou o pedido (${r.status}): ${motivo}`);
}

async function gerarLegenda(b) {
  if (!E.OPENAI_API_KEY) throw erro(400, 'Falta OPENAI_API_KEY no .env (a mesma chave do bot) para gerar texto.');
  const u = String(b.imagem_url ?? '');
  const eventoId = Number(b.evento_id) || null;
  let imagem = null;
  const id = u.match(IMG)?.[1];
  if (id) {
    const [r] = await q('select dados from app.imagens where id=$1', [id]);
    if (!r) throw erro(404, 'Imagem não encontrada. Envie de novo.');
    imagem = `data:image/jpeg;base64,${r.dados.toString('base64')}`;
  } else if (/^https:\/\//.test(u)) imagem = u;
  else if (!eventoId) throw erro(400, 'Envie uma imagem ou escolha o evento primeiro.');
  const eventos = await q('select * from app.eventos where ativo and data_evento > now() order by data_evento');
  const ev = eventos.find((e) => e.id === eventoId);
  const v = ev && varsEvento(ev);
  const dados = v && { lote: v.lote, promo: v.promo, atracoes: v.atracoes };
  const resp = await chamarIA(pedidoLegenda({ modelo: E.OPENAI_MODEL, imagem, eventos, eventoId, dados }));
  return lerLegenda(resp, eventos);
}

// ── divulgar no grupo (botão do evento) ──
async function textoFinal(b) {
  const texto = String(b.texto ?? '').trim();
  if (!texto) throw erro(400, 'Escreva o texto.');
  const [e] = b.evento_id ? await q('select * from app.eventos where id=$1', [b.evento_id]) : [];
  return render(texto, varsEvento(e));
}

async function divulgar(b) {
  const grupo = (await q("select valor from app.config where chave='grupo_jid'"))[0]?.valor;
  if (!grupo) throw erro(400, 'Escolha o grupo em WhatsApp antes de divulgar.');
  const texto = await textoFinal(b);
  const u = String(b.imagem_url ?? '');
  // A Evolution busca a arte do painel pela rede interna, como no 01-agenda.
  const media = IMG.test(u) ? `http://painel.interno:8080${u}` : /^https:\/\//.test(u) ? u : null;
  if (media) await evo('POST', `/message/sendMedia/${INST}`, { number: grupo, mediatype: 'image', mimetype: 'image/jpeg', media, caption: texto });
  else await evo('POST', `/message/sendText/${INST}`, { number: grupo, text: texto });
  return { ok: true };
}

async function saude(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    return r.ok;
  } catch { return false; }
}

// ── rotas ──
const rotas = [
  ['GET', '/api/estado', async () => (await q(`select
    (select valor from app.config where chave='bot_ligado') <> 'false' as bot_ligado,
    (select count(*) from app.pedidos where status='aguardando_validacao')::int as validar,
    (select count(*) from app.pedidos where status in ('aguardando_comprovante','coletando_dados'))::int as em_andamento,
    (select count(*) from app.ofertas_venda where status='nova')::int as ofertas_novas,
    (select count(*) from app.conversas where pausado_ate > now())::int as pausadas,
    (select count(distinct (canal, contato_id)) from app.historico where criado_em >= ${HOJE})::int as contatos_hoje,
    (select count(*) from app.historico where direcao='in' and criado_em >= ${HOJE})::int as mensagens_hoje,
    (select count(*) from app.pedidos where status='aprovado' and atualizado_em >= ${HOJE})::int as aprovados_hoje,
    (select coalesce(sum(valor_total),0) from app.pedidos where status='aprovado' and atualizado_em >= ${HOJE})::float as receita_hoje,
    (select count(*) from app.envios_agenda where data = (now() at time zone 'America/Bahia')::date)::int as agenda_enviadas,
    (select count(*) from app.agenda a left join app.eventos e on e.id = a.evento_id where a.ativo and (a.evento_id is null or (e.ativo and e.data_evento > now())) and extract(dow from now() at time zone 'America/Bahia')::int = any(a.dias_semana))::int as agenda_hoje,
    now() as agora`))[0]],

  ['GET', '/api/whatsapp', whatsapp],
  ['POST', '/api/whatsapp/conectar', conectar],
  ['POST', '/api/whatsapp/desconectar', async () => { await evo('DELETE', `/instance/logout/${INST}`); return whatsapp(); }],
  ['POST', '/api/whatsapp/reiniciar', async () => { await evo('POST', `/instance/restart/${INST}`); return whatsapp(); }],
  ['POST', '/api/whatsapp/webhook', async () => { await evo('POST', `/webhook/set/${INST}`, { webhook: WEBHOOK }); return whatsapp(); }],
  ['GET', '/api/whatsapp/grupos', async () => (await evo('GET', `/group/fetchAllGroups/${INST}?getParticipants=false`))
    .map((g) => ({ jid: g.id, nome: g.subject, tamanho: g.size ?? null })).sort((a, b) => String(a.nome).localeCompare(b.nome))],
  ['PUT', '/api/whatsapp/grupo', async (_, b) => {
    if (b.jid && !/@g\.us$/.test(b.jid)) throw erro(400, 'Isso não é o id de um grupo (termina em @g.us).');
    await q("update app.config set valor=$1 where chave='grupo_jid'", [b.jid ?? '']);
    return whatsapp();
  }],

  ['GET', '/api/conversas', async () => q(`select c.canal, c.contato_id, c.nome, c.estado, c.pausado_ate, c.atualizado_em,
      coalesce(c.pausado_ate > now(), false) as pausado, h.texto as ultima, h.direcao as ultima_direcao, h.criado_em as ultima_em,
      (select count(*) from app.pedidos p where p.canal=c.canal and p.contato_id=c.contato_id and p.status in ${ABERTOS})::int as pedidos_abertos
    from app.conversas c left join lateral (select texto, direcao, criado_em from app.historico h
      where h.canal=c.canal and h.contato_id=c.contato_id order by id desc limit 1) h on true
    order by coalesce(c.pausado_ate > now(), false) desc, coalesce(h.criado_em, c.atualizado_em) desc limit 200`)],
  ['GET', /^\/api\/conversas\/(whatsapp|instagram)\/([^/]+)$/, async ([canal, id]) => {
    const [conversa] = await q('select *, coalesce(pausado_ate > now(), false) as pausado from app.conversas where canal=$1 and contato_id=$2', [canal, id]);
    if (!conversa) throw erro(404, 'Conversa não encontrada.');
    const historico = (await q('select direcao, texto, criado_em from app.historico where canal=$1 and contato_id=$2 order by id desc limit 150', [canal, id])).reverse();
    const pedidos = await q('select p.*, e.nome as evento from app.pedidos p left join app.eventos e on e.id=p.evento_id where p.canal=$1 and p.contato_id=$2 order by p.id desc', [canal, id]);
    return { conversa, historico, pedidos };
  }],
  ['POST', /^\/api\/conversas\/(whatsapp|instagram)\/([^/]+)\/pausa$/, async ([canal, id], b) => {
    if (b.pausar) await q(`insert into app.conversas (canal, contato_id, estado, pausado_ate) values ($1, $2, 'humano', now() + make_interval(hours => $3))
      on conflict (canal, contato_id) do update set estado='humano', pausado_ate=excluded.pausado_ate, atualizado_em=now()`, [canal, id, await horasPausa()]);
    else await q("update app.conversas set estado='inicio', contexto='{}', pausado_ate=null, atualizado_em=now() where canal=$1 and contato_id=$2", [canal, id]);
    return { ok: true };
  }],
  ['POST', /^\/api\/conversas\/(whatsapp|instagram)\/([^/]+)\/mensagem$/, async ([canal, id], b) => {
    const texto = String(b.texto ?? '').trim();
    if (!texto) throw erro(400, 'Escreva a mensagem.');
    await enviarManual(canal, id, texto);
    return { ok: true };
  }],

  ['GET', '/api/pedidos', async (_, __, url) => {
    const s = url.searchParams.get('status') || 'abertos';
    const filtro = s === 'abertos' ? `p.status in ${ABERTOS}` : s === 'todos' ? 'true' : 'p.status = $1';
    return q(`select p.*, e.nome as evento, c.nome as nome_contato from app.pedidos p left join app.eventos e on e.id=p.evento_id
      left join app.conversas c on c.canal=p.canal and c.contato_id=p.contato_id where ${filtro} order by p.id desc limit 300`,
    s === 'abertos' || s === 'todos' ? [] : [s]);
  }],
  ['POST', /^\/api\/pedidos\/(\d+)\/(aprovar|recusar)$/, async ([id, acao], b) =>
    comandoAdmin(`/${acao} ${id}${acao === 'recusar' && b.motivo ? ` ${String(b.motivo).replace(/\s+/g, ' ')}` : ''}`)],
  ['GET', /^\/api\/pedidos\/(\d+)\/comprovante$/, async ([id], _, __, res) => {
    const [p] = await q('select comprovante_url from app.pedidos where id=$1', [id]);
    const u = p?.comprovante_url;
    if (!u) throw erro(404, 'Esse pedido não tem comprovante.');
    if (/^https?:\/\//.test(u)) { res.writeHead(302, { Location: u }); return res.end(); }
    const m = await evo('POST', `/chat/getBase64FromMediaMessage/${INST}`, { message: { key: { id: u.replace(/^wa:/, '') } }, convertToMp4: false });
    res.writeHead(200, { 'Content-Type': m.mimetype || 'application/octet-stream', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(Buffer.from(m.base64, 'base64'));
  }],

  ['POST', '/api/imagens', async (_, b) => salvarImagem(b)],
  ['POST', '/api/legenda', async (_, b) => gerarLegenda(b)],
  ['POST', '/api/previa', async (_, b) => ({ texto: await textoFinal(b) })],
  ['POST', '/api/divulgar', async (_, b) => divulgar(b)],
  // Seletor do Google Drive no navegador (docs/SETUP.md). Nada secreto: o client id e a chave de API são públicos por natureza.
  ['GET', '/api/google', async () => (E.GOOGLE_CLIENT_ID && E.GOOGLE_API_KEY && E.GOOGLE_APP_ID
    ? { client_id: E.GOOGLE_CLIENT_ID, api_key: E.GOOGLE_API_KEY, app_id: E.GOOGLE_APP_ID } : null)],
  // Eventos com o lote vigente e o preço já calculados (mesma regra do bot).
  ['GET', '/api/t/eventos', async () => (await q(tabela('eventos').listar)).map((e) => ({
    ...e, preco_texto: precoTexto(e), lote_atual: nomeLote(loteAtual(e)), promos_ativas: promosAtivas(e).length,
  }))],

  ['GET', /^\/api\/t\/(\w+)$/, async ([t]) => q(tabela(t).listar)],
  ['POST', /^\/api\/t\/(\w+)$/, async ([t], b) => { const s = sqlInserir(t, b); return (await q(s.text, s.values))[0]; }],
  ['PUT', /^\/api\/t\/(\w+)\/([^/]+)$/, async ([t, pk], b) => {
    const s = sqlAtualizar(t, decodeURIComponent(pk), b);
    const [linha] = await q(s.text, s.values);
    if (!linha) throw erro(404, 'Não achei esse registro.');
    return linha;
  }],
  ['DELETE', /^\/api\/t\/(\w+)\/([^/]+)$/, async ([t, pk]) => { const s = sqlApagar(t, decodeURIComponent(pk)); await q(s.text, s.values); return { ok: true }; }],

  ['GET', '/api/sistema', async () => {
    const [banco, evolution, n8n, nocodb, tunel] = await Promise.all([
      q('select 1').then(() => true, () => false),
      fetch(`${E.EVOLUTION_URL}/instance/fetchInstances`, { headers: { apikey: E.EVOLUTION_API_KEY }, signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false),
      saude(`${E.N8N_URL}/healthz`),
      saude('http://nocodb:8080/api/v1/health'),
      fetch('http://cloudflared:2000/quicktunnel', { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).then((j) => j.hostname || null, () => null),
    ]);
    const base = (E.WEBHOOK_URL || '').replace(/\/?$/, '/');
    return {
      servicos: { banco, evolution, n8n, nocodb },
      links: { n8n: E.LINK_N8N, nocodb: E.LINK_NOCODB },
      webhook_manychat: tunel ? `https://${tunel}/webhook/manychat` : `${base}webhook/manychat`,
      tunel: !!tunel,
      instagram: {
        webhook: E.LINK_PAINEL ? `${E.LINK_PAINEL.replace(/\/$/, '')}/meta/instagram` : 'https://painel.192-102-141-32.sslip.io/meta/instagram',
        configurado: !!(E.IG_ACCESS_TOKEN && E.IG_APP_SECRET && E.IG_USER_ID && E.IG_VERIFY_TOKEN),
      },
    };
  }],
];

// ── servidor ──
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

async function estatico(path, res) {
  const arq = normalize(join(DIST, path));
  const seguro = arq.startsWith(DIST) && extname(arq);
  try {
    const dado = await readFile(seguro ? arq : join(DIST, 'index.html'));
    const tipo = seguro ? TIPOS[extname(arq)] ?? 'application/octet-stream' : TIPOS['.html'];
    res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(dado);
  } catch {
    if (seguro) { res.writeHead(404); return res.end(); }
    res.writeHead(500, { 'Content-Type': 'text/plain' }).end('Painel sem build (npm run build).');
  }
}

async function lerCorpo(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 8e6) throw erro(413, 'Corpo grande demais.'); } // imagem em base64
  if (!s) return {};
  try { return JSON.parse(s); } catch { throw erro(400, 'JSON inválido.'); }
}

// ── Instagram oficial: a Meta chama aqui (sem Basic Auth; quem protege é a assinatura) ──
async function lerBruto(req) {
  const partes = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > 1e6) throw erro(413, 'Corpo grande demais.'); partes.push(c); }
  return Buffer.concat(partes);
}
const nomesIg = new Map(); // id -> "Nome (@usuario)", guardado por 1 dia
async function nomeInstagram(id) {
  const c = nomesIg.get(id);
  if (c && c.ate > Date.now()) return c.nome;
  try {
    const r = await fetch(`${E.GRAPH_URL}/${id}?fields=name,username`, { headers: { Authorization: `Bearer ${E.IG_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(3000) });
    const j = await r.json();
    const nome = j.username ? (j.name ? `${j.name} (@${j.username})` : `@${j.username}`) : (j.name || null);
    if (nomesIg.size > 5000) nomesIg.clear();
    nomesIg.set(id, { nome, ate: Date.now() + 864e5 });
    return nome;
  } catch { return null; }
}
async function webhookMeta(req, url, res) {
  if (req.method === 'GET') {
    const c = desafio(url.searchParams, E.IG_VERIFY_TOKEN);
    return c === null ? res.writeHead(403).end() : res.writeHead(200, { 'Content-Type': 'text/plain' }).end(c);
  }
  if (req.method !== 'POST') return res.writeHead(405).end();
  let cru;
  try { cru = await lerBruto(req); } catch { return res.writeHead(413).end(); }
  if (!assinaturaValida(cru, req.headers['x-hub-signature-256'], E.IG_APP_SECRET)) {
    console.error('meta/instagram: assinatura inválida (IG_APP_SECRET errado ou chamada falsa)');
    return res.writeHead(403).end();
  }
  res.writeHead(200).end('EVENT_RECEIVED'); // a Meta quer resposta rápida; o resto segue em segundo plano
  let corpo;
  try { corpo = JSON.parse(cru.toString('utf8')); } catch { return; }
  for (const ev of eventosInstagram(corpo)) {
    // Nome para a aba Conversas (o webhook só traz o número do contato). Sem nome, segue assim mesmo.
    const quem = ev.message?.is_echo ? null : ev.sender?.id;
    if (quem && E.IG_ACCESS_TOKEN) ev._nome = await nomeInstagram(quem);
    try {
      const r = await fetch(`${E.N8N_URL}/webhook/instagram-meta`, {
        method: 'POST', headers: { 'x-painel-token': E.PAINEL_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify(ev), signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) console.error('meta/instagram: n8n respondeu', r.status);
    } catch (e) { console.error('meta/instagram: n8n fora do ar', e.message); }
  }
}

// InfinitePay (cartão parcelado): o aviso de pagamento chega em /pagamento/infinitepay/<segredo>. O aviso não
// tem assinatura: o segredo no caminho barra chamada solta, e o n8n (10-cartao) ainda confere na InfinitePay
// (/payment_check) antes de confirmar. Aqui só anota em app.cartao_links; responde 200 rápido como pedem.
const iguais = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
async function webhookInfinitePay(req, url, res) {
  const segredo = decodeURIComponent(url.pathname.slice('/pagamento/infinitepay/'.length));
  if (!E.INFINITEPAY_WEBHOOK_TOKEN || !iguais(segredo, E.INFINITEPAY_WEBHOOK_TOKEN)) return res.writeHead(404).end();
  if (req.method !== 'POST') return res.writeHead(405).end();
  let corpo;
  try { corpo = JSON.parse((await lerBruto(req)).toString('utf8')); } catch { return res.writeHead(400).end(); }
  const nsu = String(corpo?.order_nsu ?? '');
  if (!/^bf-\d+$/.test(nsu)) return res.writeHead(200).end('ok'); // não é pedido do robô
  try {
    await q(`update app.cartao_links set aviso=$2::jsonb, aviso_em=now(),
        transaction_nsu=coalesce($3, transaction_nsu), slug=coalesce($4, slug)
      where order_nsu=$1 and pago_em is null`,
    [nsu, JSON.stringify(corpo), corpo.transaction_nsu ? String(corpo.transaction_nsu) : null, corpo.invoice_slug ? String(corpo.invoice_slug) : null]);
    res.writeHead(200).end('ok');
  } catch (e) {
    console.error('pagamento/infinitepay:', e.message);
    res.writeHead(500).end(); // a InfinitePay tenta de novo
  }
}

export const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/saude') return res.writeHead(200).end('ok');
  if (url.pathname === '/meta/instagram') return webhookMeta(req, url, res);
  if (url.pathname.startsWith('/pagamento/infinitepay/')) return webhookInfinitePay(req, url, res);
  const img = req.method === 'GET' && url.pathname.match(IMG);
  if (img) return servirImagem(img[1], res);
  if (!autorizado(req.headers.authorization, E.PAINEL_USUARIO, E.PAINEL_SENHA)) {
    return res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="BF Tickets", charset="UTF-8"' }).end('Login necessário');
  }
  if (!url.pathname.startsWith('/api/')) return estatico(url.pathname, res);
  try {
    for (const [m, p, fn] of rotas) {
      if (m !== req.method) continue;
      const args = typeof p === 'string' ? (p === url.pathname ? [] : null) : url.pathname.match(p)?.slice(1).map(decodeURIComponent);
      if (!args) continue;
      const corpo = ['POST', 'PUT'].includes(req.method) ? await lerCorpo(req) : {};
      const r = await fn(args, corpo, url, res);
      if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(r ?? { ok: true }));
      return;
    }
    throw erro(404, 'Rota não existe.');
  } catch (e) {
    const status = e.status ?? (e.code?.startsWith?.('22') || e.code?.startsWith?.('23') ? 400 : 500);
    if (status === 500) console.error(req.method, url.pathname, e);
    const msg = status === 400 && e.code ? `Valor inválido: ${e.message}` : e.message;
    if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error: msg }));
  }
});

if (!E.PAINEL_SENHA) { console.error('PAINEL_SENHA vazia: o painel não sobe sem senha.'); process.exit(1); }
// Tabela criada aqui (não no init.sql) para valer também em banco que já existe.
await q('create table if not exists app.imagens (id uuid primary key default gen_random_uuid(), dados bytea not null, criado_em timestamptz not null default now())');
// Setores, lotes, promoções, atrações e pasta do Drive (src/templates.js explica o formato).
await q(`alter table app.eventos add column if not exists setores text[] not null default '{}',
  add column if not exists lotes jsonb not null default '[]', add column if not exists promos jsonb not null default '[]',
  add column if not exists atracoes text, add column if not exists drive_pasta text;
alter table app.pedidos add column if not exists setor text, add column if not exists lote text;
insert into app.config (chave, valor) values ('humanizar', 'true'), ('atendente_nome', 'Bia') on conflict do nothing`);
// Textos do bot: entra o que é novo e troca o padrão antigo pelo novo só onde o dono não editou.
for (const [chave, texto] of Object.entries(TEXTOS_PADRAO)) {
  await q(`insert into app.mensagens (chave, texto) values ($1, $2)
    on conflict (chave) do update set texto = excluded.texto where app.mensagens.texto = any($3)`, [chave, texto, TEXTOS_ANTERIORES[chave] ?? []]);
}
servidor.listen(8080, () => console.log('painel em :8080'));
