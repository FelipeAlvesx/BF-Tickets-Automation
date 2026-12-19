// Cartão parcelado (InfinitePay): o cliente paga o valor da BF (sem a taxa da ticketeira) num link da
// InfinitePay, em até 12x. TRAVA (pedido do Guilherme, 18/12/2026): a BF não paga taxa de parcelamento, então
// todo link sai com options.assured_installments = 0 (taxas repassadas ao comprador em todas as parcelas).
// Essa opção só vale com a chave da API (X-Api-Key, env INFINITEPAY_API_KEY): sem chave a InfinitePay recusa
// o link (cai no aviso de erro ao admin) e a Ana nem oferece o parcelado (config infinitepay_chave_ok).
// A InfinitePay avisa o pagamento no
// painel (/pagamento/infinitepay/<segredo>); o aviso não tem assinatura, então o robô confere de novo em
// /payment_check antes de confirmar o pedido.

import { textoBot, formatarPreco, ticketeira } from './templates.js';
import { lit } from './sql.js';

export const API_INFINITEPAY = 'https://api.checkout.infinitepay.io';
export const CARTAO_JANELA_HORAS = 48;

const centavosCartao = (v) => Math.round(Number(v) * 100);
const fim8 = (n) => String(n).replace(/\D/g, '').slice(-8);

// A Ana oferece o parcelado? cfg.parcelado_auto = 'true' e a InfiniteTag cadastrada.
// parcelado_eventos ("15, 18") limita a algumas festas; parcelado_contatos limita a alguns números (teste).
export function parceladoAtivo(cfg = {}, eventoId, contato = '') {
  if (String(cfg.parcelado_auto) !== 'true' || !handle(cfg) || !repasseGarantido(cfg)) return false;
  const ids = String(cfg.parcelado_eventos ?? '').split(/[^\d]+/).filter(Boolean).map(Number);
  if (ids.length && !ids.includes(Number(eventoId))) return false;
  const contatos = String(cfg.parcelado_contatos ?? '').split(/[,;\s]+/).filter(Boolean);
  return !contatos.length || contatos.some((n) => fim8(n) && fim8(n) === fim8(contato));
}

// A trava do repasse vale por um destes: a chave da API (manda assured_installments = 0 em cada link) ou o
// padrão da conta "Repassar todas as taxas" (Checkout › Configurações › Meios de pagamento), conferido na tela
// com o Guilherme em 18/12/2026 (config infinitepay_repasse_conta = 'true'). Sem nenhum dos dois, nada sai.
export const repasseGarantido = (cfg = {}) => String(cfg.infinitepay_chave_ok) === 'true' || String(cfg.infinitepay_repasse_conta) === 'true';

// InfiniteTag sem o $ (a API quer assim).
export const handle = (cfg = {}) => String(cfg.infinitepay_handle ?? '').trim().replace(/^\$/, '');
export const orderNsu = (pedidoId) => `bf-${Number(pedidoId)}`;

const nomeEvento = (p, e) => (e?.nome ?? '').trim() + (p.setor ? ` (${p.setor})` : '');

// O que o comprador lê na página de pagamento: "🎟 2 ingressos · Oboé de Carnaval (Pista) · BF Tickets · pedido #31".
export const descricaoLink = (p, e) => {
  const q = Number(p.quantidade) || 1;
  return `🎟 ${q} ingresso${q > 1 ? 's' : ''} · ${nomeEvento(p, e)} · BF Tickets · pedido #${p.id}`.slice(0, 120);
};

// Nome do perfil vira nome do comprador só sem emoji/símbolo e com pelo menos 2 letras ("Ana Paula" sim, "🔥" não).
export const nomeCliente = (s) => {
  const n = String(s ?? '').replace(/\s+/g, ' ').trim();
  return n.length >= 2 && n.length <= 80 && /^[\p{L}][\p{L} .'-]*$/u.test(n) ? n : null;
};

// Corpo de POST /links. Um item só com o total do pedido (centavosCartao): assim o valor bate com o que a Ana disse.
export function corpoLink(p, e, cfg, webhookUrl, comChave = true) {
  const corpo = {
    handle: handle(cfg),
    order_nsu: orderNsu(p.id),
    items: [{ quantity: 1, price: centavosCartao(p.valor_total), description: descricaoLink(p, e) }],
  };
  // Depois de pagar, o cliente volta para a conversa com a Ana (WhatsApp do robô, config robo_numero).
  const robo = String(cfg.robo_numero ?? '').replace(/\D/g, '');
  if (p.canal === 'whatsapp' && robo) corpo.redirect_url = `https://wa.me/${robo}?text=${encodeURIComponent(`Paguei o pedido #${p.id} 💳`)}`;
  // Trava: nenhuma parcela por conta da BF (taxas repassadas ao comprador); um link só, um pagamento só.
  // Essas opções exigem a chave; sem ela vale o padrão da conta (Repassar todas as taxas).
  // Sem a etapa de endereço (ingresso não tem entrega): a página fica mais curta.
  if (comChave) corpo.options = { assured_installments: 0, single_payment: true, require_delivery_address: false };
  if (webhookUrl) corpo.webhook_url = webhookUrl;
  // Contato já preenchido na página: telefone (WhatsApp) e nome (o do pedido ou o do perfil, só se parecer nome).
  const cliente = {};
  const nome = nomeCliente(p.nome) || nomeCliente(p.nome_contato);
  if (nome) cliente.name = nome;
  if (p.canal === 'whatsapp' && /^\d{12,13}$/.test(String(p.contato_id))) cliente.phone_number = `+${p.contato_id}`;
  if (Object.keys(cliente).length) corpo.customer = cliente;
  return corpo;
}

// A documentação não diz o nome do campo da URL na resposta: aceita os nomes prováveis e, se não achar,
// a primeira URL https da InfinitePay que aparecer.
export function urlDaResposta(r) {
  if (!r || typeof r !== 'object') return null;
  for (const k of ['url', 'link', 'checkout_url', 'payment_url']) {
    if (typeof r[k] === 'string' && /^https:\/\//.test(r[k])) return r[k];
  }
  if (r.data && typeof r.data === 'object') return urlDaResposta(r.data);
  const m = JSON.stringify(r).match(/https:\/\/[^"\s]*infinitepay[^"\s]*/i);
  return m ? m[0].replace(/\\\//g, '/') : null;
}

export const corpoCheck = (l, cfg) => ({ handle: handle(cfg), order_nsu: l.order_nsu, transaction_nsu: l.transaction_nsu, slug: l.slug });

// d = {config, novos, avisos} (sqlCartaoCarregar). Devolve as chamadas à InfinitePay, uma por item.
// Sem a chave (temChave = false) o link NÃO é criado: a rota inválida volta sem URL e cai no aviso de erro,
// para nunca sair link com a taxa por conta da BF.
export function planejarCartao(d, webhookUrl, temChave = true) {
  const cfg = d.config ?? {};
  if (!handle(cfg)) return [];
  const evento = (id) => (d.eventos ?? []).find((e) => Number(e.id) === Number(id)) ?? null;
  return [
    ...(d.novos ?? []).map((p) => ({
      tipo: 'criar',
      rota: temChave || String(cfg.infinitepay_repasse_conta) === 'true' ? 'links' : 'sem-repasse-garantido-trava',
      pedido: p, body: corpoLink(p, evento(p.evento_id), cfg, webhookUrl, temChave),
    })),
    ...(d.avisos ?? []).map((l) => ({ tipo: 'checar', rota: 'payment_check', link: l, body: corpoCheck(l, cfg) })),
  ];
}

// planos[i] casa com respostas[i] (o node HTTP devolve na mesma ordem). Monta o SQL e as mensagens.
export function aplicarCartao(planos, respostas, d) {
  const textos = d.textos ?? {};
  const cfg = d.config ?? {};
  const atendente = String(cfg.atendente_nome ?? '').trim();
  const evento = (id) => (d.eventos ?? []).find((e) => Number(e.id) === Number(id)) ?? null;
  const sql = [];
  const envios = [];
  const avisos = [];
  const vars = (p) => {
    const e = evento(p.evento_id);
    return {
      atendente, pedido_id: p.id, canal: p.canal, contato: p.contato_id, quantidade: p.quantidade,
      evento: nomeEvento(p, e), total: formatarPreco(p.valor_total), ticketeira: ticketeira(e),
      item_telefone: p.canal === 'instagram' ? '\n• Telefone com DDD' : '',
    };
  };
  const falar = (p, mensagens) => {
    for (const m of mensagens) sql.push(`insert into app.historico (canal, contato_id, direcao, texto) values (${lit(p.canal)}, ${lit(p.contato_id)}, 'out', ${lit(m.texto)})`);
    envios.push({ canal: p.canal, contato: p.contato_id, mensagens });
  };

  planos.forEach((pl, i) => {
    const r = respostas[i] ?? {};
    if (pl.tipo === 'criar') {
      const p = pl.pedido;
      const url = urlDaResposta(r);
      if (url) {
        sql.push(`insert into app.cartao_links (pedido_id, order_nsu, url) values (${Number(p.id)}, ${lit(orderNsu(p.id))}, ${lit(url)}) on conflict (pedido_id) do nothing`);
        falar(p, [{ tipo: 'texto', texto: textoBot(textos, 'cartao_link', vars(p)) }, { tipo: 'texto', texto: url }]);
      } else {
        // Grava a falha para não tentar (e avisar) de novo a cada rodada: o admin manda o link na mão.
        const motivo = String(r.error?.message ?? r.message ?? r.error ?? JSON.stringify(r)).slice(0, 200);
        sql.push(`insert into app.cartao_links (pedido_id, order_nsu, erro) values (${Number(p.id)}, ${lit(orderNsu(p.id))}, ${lit(motivo)}) on conflict (pedido_id) do nothing`);
        falar(p, [{ tipo: 'texto', texto: textoBot(textos, 'cartao_link_erro', vars(p)) }]);
        avisos.push(textoBot(textos, 'admin_cartao_erro', { ...vars(p), motivo }));
      }
      return;
    }
    const l = pl.link;
    const p = l.pedido;
    const pago = r.success === true && r.paid === true;
    if (!pago || !p) {
      sql.push(`update app.cartao_links set checado_em=now() where pedido_id=${Number(l.pedido_id)}`);
      return;
    }
    // paid_amount pode ser maior (juros por conta do cliente); o valor da cobrança tem que ser o do pedido.
    if (Number(r.amount) !== centavosCartao(p.valor_total)) {
      sql.push(`update app.cartao_links set checado_em=now(), erro=${lit(`valor ${r.amount} != ${centavosCartao(p.valor_total)}`)} where pedido_id=${Number(p.id)}`);
      avisos.push(textoBot(textos, 'admin_cartao_valor_diferente', { ...vars(p), valor: formatarPreco(Number(r.amount) / 100) }));
      return;
    }
    const v = { ...vars(p), parcelas: Number(r.installments) || 1, valor_pago: formatarPreco(Number(r.paid_amount ?? r.amount) / 100) };
    sql.push(`update app.cartao_links set pago_em=now(), checado_em=now(), valor_pago=${lit(Number(r.paid_amount ?? r.amount) / 100)}, parcelas=${lit(v.parcelas)} where pedido_id=${Number(p.id)} and pago_em is null`);
    sql.push(`update app.pedidos set status='coletando_dados', comprovante_url=${lit(`infinitepay:${l.transaction_nsu}`)}, atualizado_em=now() where id=${Number(p.id)} and status='aguardando_comprovante'`);
    sql.push(`update app.conversas set estado='coletando_dados', atualizado_em=now() where canal=${lit(p.canal)} and contato_id=${lit(p.contato_id)} and estado='aguardando_cartao' and (contexto->>'pedido_id')::int=${Number(p.id)}`);
    falar(p, [{ tipo: 'texto', texto: textoBot(textos, 'cartao_confirmado', v) }]);
    avisos.push(textoBot(textos, 'admin_cartao_confirmado', v));
  });
  return { sql: sql.length ? `with ${sql.map((s, i) => `c${i} as (${s})`).join(',\n')}\nselect 1 as ok` : 'select 1 as ok', envios, avisos };
}

// Pedidos de cartão ainda sem link, avisos de pagamento ainda não conferidos e o que monta as mensagens.
export function sqlCartaoCarregar() {
  return `select
  (select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('nome_contato',
      (select c.nome from app.conversas c where c.canal = p.canal and c.contato_id = p.contato_id limit 1)) order by p.id), '[]') from app.pedidos p
    where p.forma = 'cartao' and p.status = 'aguardando_comprovante' and p.criado_em > now() - interval '${CARTAO_JANELA_HORAS} hours'
      and not exists (select 1 from app.cartao_links l where l.pedido_id = p.id)) as novos,
  (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('pedido', to_jsonb(p)) order by l.pedido_id), '[]')
    from app.cartao_links l join app.pedidos p on p.id = l.pedido_id
    where l.pago_em is null and l.transaction_nsu is not null and l.slug is not null and p.status = 'aguardando_comprovante'
      -- aviso novo ainda não conferido; e, nos 30 min depois de um aviso, confere de novo a cada minuto
      -- (o aviso pode chegar antes de o /payment_check já dizer "pago")
      and (l.checado_em is null or l.checado_em < l.aviso_em
        or (l.checado_em < now() - interval '1 minute' and l.aviso_em > now() - interval '30 minutes'))) as avisos,
  (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from app.eventos e) as eventos,
  (select coalesce(jsonb_object_agg(chave, texto), '{}') from app.mensagens) as textos,
  (select coalesce(jsonb_object_agg(chave, valor), '{}') from app.config) as config`;
}
