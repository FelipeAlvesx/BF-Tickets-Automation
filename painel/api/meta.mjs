// Webhook do Instagram pela API oficial da Meta (substitui o ManyChat).
// A Meta chama /meta/instagram no painel: GET para confirmar a URL, POST com as mensagens.
// O POST só vale com a assinatura X-Hub-Signature-256 (HMAC-SHA256 do corpo cru com o segredo do app):
// sem isso qualquer um poderia inventar mensagens e fazer o robô responder.
import { createHmac, timingSafeEqual } from 'node:crypto';

export function assinaturaValida(cru, cabecalho, segredo) {
  if (!segredo || typeof cabecalho !== 'string' || !cabecalho.startsWith('sha256=')) return false;
  const esperado = Buffer.from(createHmac('sha256', segredo).update(cru).digest('hex'));
  const recebido = Buffer.from(cabecalho.slice(7).toLowerCase());
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

// Confirmação da URL (GET ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...): devolve o challenge ou null.
export function desafio(params, verifyToken) {
  if (!verifyToken) return null;
  if (params.get('hub.mode') !== 'subscribe' || params.get('hub.verify_token') !== verifyToken) return null;
  return params.get('hub.challenge') ?? null;
}

// Corpo do POST -> lista de eventos `messaging` (um por mensagem), para o n8n tratar um de cada vez.
export function eventosInstagram(corpo) {
  if (corpo?.object !== 'instagram') return [];
  return (corpo.entry ?? []).flatMap((e) => e?.messaging ?? []).filter((m) => m && typeof m === 'object');
}
