// Adaptadores: Evolution (WhatsApp), Instagram (API oficial da Meta) e ManyChat (antigo) <-> formato do core.
// Mensagem do core: {tipo:'texto', texto} | {tipo:'imagem'|'documento', url?|base64?, texto?, mimetype?, fileName?}

// Celular BR: o WhatsApp às vezes entrega 5571 + 8 dígitos (sem o 9 extra) e a gente guarda com 9.
// Devolve as formas equivalentes do mesmo número, para comparar e para buscar no banco.
export function variantesNumero(n) {
  const d = String(n ?? '').replace(/\D/g, '');
  const sem9 = d.match(/^(55\d{2})(\d{8})$/);
  const com9 = d.match(/^(55\d{2})9(\d{8})$/);
  return [d, sem9 && `${sem9[1]}9${sem9[2]}`, com9 && `${com9[1]}${com9[2]}`].filter(Boolean);
}

// Webhook messages.upsert da Evolution v2 -> {id, contato_id, nome, texto, midia, fromMe} ou null (ignorar).
// Mensagens enviadas pela API não voltam aqui (emitOwnEvents=false): fromMe = alguém digitou no celular.
export function normalizarEvolution(body) {
  if (!body || body.event !== 'messages.upsert') return null;
  const d = Array.isArray(body.data) ? body.data[0] : body.data;
  const key = d?.key ?? {};
  const jid = key.remoteJidAlt && String(key.remoteJid).endsWith('@lid') ? key.remoteJidAlt : key.remoteJid;
  if (!jid || !key.id) return null;
  if (/@(g\.us|broadcast|newsletter)$/.test(jid)) return null; // grupos, status, canais
  const m = d.message ?? {};
  const texto = m.conversation ?? m.extendedTextMessage?.text ?? m.imageMessage?.caption ?? m.documentMessage?.caption
    ?? m.documentWithCaptionMessage?.message?.documentMessage?.caption ?? m.buttonsResponseMessage?.selectedDisplayText
    ?? m.listResponseMessage?.title ?? '';
  let midia = null;
  const doc = m.documentMessage ?? m.documentWithCaptionMessage?.message?.documentMessage;
  if (m.imageMessage) midia = { tipo: 'imagem', mimetype: m.imageMessage.mimetype ?? 'image/jpeg' };
  else if (doc) midia = { tipo: 'documento', mimetype: doc.mimetype ?? '', fileName: doc.fileName ?? 'arquivo' };
  else if (m.audioMessage || m.videoMessage || m.stickerMessage) midia = { tipo: m.audioMessage ? 'audio' : m.videoMessage ? 'video' : 'sticker' };
  if (midia) {
    midia.ref = `wa:${key.id}`;
    if (m.base64) midia.base64 = m.base64;
  }
  if (!texto && !midia) return null; // reação, protocolo, enquete...
  return {
    id: key.id,
    contato_id: String(jid).split('@')[0],
    nome: key.fromMe ? null : d.pushName || null,
    texto: String(texto).trim(),
    midia,
    fromMe: !!key.fromMe,
  };
}

// Mensagens do core -> chamadas da Evolution. `numero` = dígitos ou JID de grupo.
// O `delay` da Evolution mostra "digitando..." antes de enviar (anti-ban: 1–4 s pelo tamanho).
export function chamadasEvolution(numero, mensagens) {
  return (mensagens ?? []).map((m) => {
    const delay = atrasoDigitando(m.texto);
    if (m.tipo === 'texto') return { endpoint: 'sendText', body: { number: numero, text: m.texto, delay } };
    const mediatype = m.tipo === 'imagem' ? 'image' : 'document';
    const body = { number: numero, mediatype, media: m.base64 ?? m.url, caption: m.texto ?? '', delay };
    if (m.mimetype) body.mimetype = m.mimetype;
    if (mediatype === 'document') body.fileName = m.fileName ?? 'comprovante.pdf';
    return { endpoint: 'sendMedia', body };
  });
}

// Explica em português um envio que a Evolution recusou (vira o alerta ao admin).
// chamada = {endpoint, body} de chamadasEvolution; resp = saída do node HTTP com onError=continue.
export function descreverFalha(chamada, resp) {
  const b = chamada?.body ?? {};
  const para = String(b.number ?? '').endsWith('@g.us') ? 'o grupo' : b.number || '?';
  const oque = chamada?.endpoint === 'sendMedia' ? (b.mediatype === 'image' ? 'imagem' : 'arquivo') : 'texto';
  const m = String(resp?.error?.message ?? resp?.error ?? resp?.message ?? 'sem id na resposta');
  let porque = m.slice(0, 160);
  // A Evolution responde 400 "[object Object]" quando o WhatsApp não confirma o número/grupo na hora
  // do envio (instabilidade ou número errado) ou quando o próprio envio falha.
  if (m.includes('[object Object]')) porque = 'o WhatsApp não aceitou o envio (número/grupo não confirmado ou instabilidade na conexão)';
  else if (/timeout|ECONNREFUSED|ECONNRESET|socket hang up/i.test(m)) porque = 'a Evolution não respondeu a tempo';
  else if (oque === 'imagem' && /^5\d\d/.test(m)) porque = `não consegui abrir a imagem ${String(b.media ?? '').slice(0, 80)} (o link precisa ser direto para JPG/PNG)`;
  return `${oque} para ${para}: ${porque}`;
}

// "Digitando…" proporcional ao tamanho, como alguém no celular: ~1 s + 30 ms por letra, até 6 s,
// com até 0,7 s de variação para não ficar com ritmo de máquina.
export function atrasoDigitando(texto, aleatorio = Math.random) {
  return Math.round(Math.min(6000, 1000 + String(texto ?? '').length * 30) + aleatorio() * 700);
}

// Corpo do External Request do ManyChat (ver manychat/SETUP.md). Aceita o corpo montado
// ({contato_id, nome, texto, comprovante_url}) e o "Full Contact Data" ({id, name, last_input_text, custom_fields}).
export function normalizarManychat(body) {
  const b = body ?? {};
  const contato = String(b.contato_id ?? b.id ?? '').trim();
  if (!contato) return null;
  let texto = String(b.texto ?? b.last_input_text ?? '').trim();
  const url = String(b.comprovante_url ?? b.custom_fields?.comprovante_url ?? '').trim() || (/^https?:\/\/\S+$/.test(texto) && /cdn|fbsbx|lookaside|instagram/.test(texto) ? texto : '');
  if (url && url === texto) texto = '';
  return {
    contato_id: contato,
    nome: String(b.nome ?? b.name ?? '').trim() || null,
    texto,
    midia: url ? { tipo: /\.pdf(\?|$)/i.test(url) ? 'documento' : 'imagem', url, mimetype: /\.pdf(\?|$)/i.test(url) ? 'application/pdf' : 'image/jpeg' } : null,
  };
}

// Resposta Dynamic Block v2 (Instagram): até 10 mensagens; só texto e imagem.
// A action grava o estado no campo `estado` do ManyChat (o fluxo usa para pedir o comprovante).
export function respostaManychat(mensagens, estado) {
  const msgs = (mensagens ?? []).flatMap((m) => {
    if (m.tipo === 'imagem' && m.url) return [{ type: 'image', url: m.url }, ...(m.texto ? [{ type: 'text', text: m.texto }] : [])];
    return m.texto ? [{ type: 'text', text: m.texto }] : [];
  }).slice(0, 10);
  const content = { type: 'instagram', messages: msgs, actions: [], quick_replies: [] };
  if (estado) {
    content.actions.push({ action: 'set_field_value', field_name: 'estado', value: estado });
    content.actions.push({ action: 'unset_field_value', field_name: 'comprovante_url' }); // já foi lido; não reenviar
  }
  return { version: 'v2', content };
}

// ── Instagram pela API oficial da Meta (substitui o ManyChat) ──
// O painel confere a assinatura da Meta e repassa ao n8n UM evento `messaging` por vez:
// {sender:{id}, recipient:{id}, timestamp, message?:{mid, text, attachments, is_echo, is_deleted}, postback?:{mid, title}}.
// Devolve {id, contato_id, nome, texto, midia, fromMe} ou null (ignorar). is_echo = a própria conta enviou
// (pelo robô, que grava o mid em mensagens_enviadas, ou por alguém no app do Instagram = handoff).
export function normalizarInstagram(ev, igId) {
  if (!ev?.sender?.id || !ev?.recipient?.id) return null;
  const m = ev.message;
  const fromMe = !!m?.is_echo;
  const contato = String(fromMe ? ev.recipient.id : ev.sender.id);
  if (igId && contato === String(igId)) return null;
  if (ev.postback) {
    const texto = String(ev.postback.title ?? ev.postback.payload ?? '').trim();
    return texto ? { id: ev.postback.mid ?? `pb:${contato}:${ev.timestamp}`, contato_id: contato, nome: ev._nome ?? null, texto, midia: null, fromMe: false } : null;
  }
  if (!m?.mid || m.is_deleted || m.is_unsupported) return null;
  const texto = String(m.quick_reply?.payload && !m.text ? m.quick_reply.payload : m.text ?? '').trim();
  let midia = null;
  for (const a of m.attachments ?? []) {
    const url = a?.payload?.url;
    if (a.type === 'image' && url) { midia = { tipo: 'imagem', url, mimetype: 'image/jpeg', ref: url }; break; }
    if (a.type === 'file' && url) { midia = { tipo: 'documento', url, mimetype: /\.pdf(\?|$)/i.test(url) ? 'application/pdf' : '', fileName: 'arquivo', ref: url }; break; }
    if (['audio', 'video'].includes(a.type)) midia = { tipo: a.type };
  }
  if (!midia && m.reply_to?.story) midia = { tipo: 'resposta_story', url: m.reply_to.story.url ?? null };
  if (!texto && !midia) return null; // curtida, figurinha, post compartilhado sem texto...
  // _nome: o painel busca "Nome (@usuario)" na Meta antes de repassar (o webhook só traz o número).
  return { id: chaveIdInstagram(m.mid), contato_id: contato, nome: fromMe ? null : ev._nome ?? null, texto, midia, fromMe };
}

// A Meta dá ids diferentes para a mesma mensagem: o envio devolve "new_ig_dm_item:...", o eco chega como
// "ig_dm_item:..." (base64 com um "A" a mais depois de cada "Z"). O número final é o mesmo: vira a chave.
export function chaveIdInstagram(id) {
  const s = String(id ?? '');
  for (const v of [s.replace(/ZA/g, 'Z'), s]) {
    const m = Buffer.from(v, 'base64').toString('latin1').match(/IGMessageID:\d+:\d+:(\d{10,})/);
    if (m) return `ig:${m[1]}`;
  }
  return s;
}

// Mensagens do core -> corpos do POST /{ig-id}/messages. O Instagram aceita até 1000 caracteres por texto.
export function chamadasInstagram(contato, mensagens) {
  const para = { id: String(contato) };
  const textos = (t) => {
    const s = String(t ?? '').trim();
    const partes = [];
    for (let i = 0; i < s.length; i += 1000) partes.push(s.slice(i, i + 1000));
    return partes.map((text) => ({ recipient: para, message: { text } }));
  };
  return (mensagens ?? []).flatMap((m) => {
    if (m.tipo === 'imagem' && /^https?:\/\//.test(m.url ?? '')) {
      return [{ recipient: para, message: { attachment: { type: 'image', payload: { url: m.url } } } }, ...textos(m.texto)];
    }
    return textos(m.texto); // documento/base64 não vão pelo Instagram: só o texto que acompanha
  });
}

// Explica em português um envio que a Meta recusou (vira o alerta ao admin).
export function descreverFalhaInstagram(chamada, resp) {
  const oque = chamada?.message?.attachment ? 'imagem' : 'texto';
  const e = resp?.error ?? {};
  const m = String(e.message ?? resp?.message ?? 'sem id na resposta');
  let porque = m.slice(0, 160);
  if (e.error_subcode === 2534022 || /outside of allowed window|fora da janela/i.test(m)) porque = 'passou de 24 h da última mensagem do cliente: responda pelo app do Instagram';
  else if (e.code === 190) porque = 'o token do Instagram venceu ou foi revogado (gerar outro no app da Meta)';
  else if (/timeout|ECONNREFUSED|ECONNRESET|socket hang up/i.test(m)) porque = 'a Meta não respondeu a tempo';
  return `${oque} no Instagram para ${chamada?.recipient?.id ?? '?'}: ${porque}`;
}

// Corpo do sendContent da API do ManyChat (aviso de /aprovar e /recusar no Instagram).
export function sendContentManychat(subscriberId, mensagens) {
  const { content } = respostaManychat(mensagens, null);
  delete content.actions;
  delete content.quick_replies;
  return { subscriber_id: Number(subscriberId), data: { version: 'v2', content } };
}
