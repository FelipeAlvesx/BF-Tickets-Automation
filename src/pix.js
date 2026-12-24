// Pix automático (Mercado Pago): o robô consulta os Pix que caíram na chave e confirma o pedido
// que espera exatamente aquele valor. Sem taxa (Pix na chave de pessoa física) e sem CNPJ.
// Valor repetido: o segundo pedido igual esperando paga 1 centavo a menos, o terceiro 2... nunca mais caro.

import { textoBot, falasBot, formatarPreco, ticketeira } from './templates.js';
import { estiloAmiga } from './redacao.js';
import { lit } from './sql.js';

export const PIX_JANELA_HORAS = 48; // pedido esperando há mais que isso não casa mais
const FOLGA_MS = 5 * 60 * 1000; // relógios diferentes: aceita Pix até 5 min "antes" do pedido

const centavos = (v) => Math.round(Number(v) * 100);

// A festa usa o Pix automático? cfg.pix_auto = 'true', chave do MP cadastrada e, se pix_auto_eventos
// tiver ids ("15, 18"), só nessas festas. Vazio = todas.
// Em teste, pix_auto_contatos limita a alguns números (compara os 8 últimos dígitos: com ou sem o 9).
export function pixAutoAtivo(cfg = {}, eventoId, contato = '') {
  if (String(cfg.pix_auto) !== 'true' || !String(cfg.pix_auto_chave ?? '').trim()) return false;
  const ids = String(cfg.pix_auto_eventos ?? '').split(/[^\d]+/).filter(Boolean).map(Number);
  if (ids.length && !ids.includes(Number(eventoId))) return false;
  const fim = (n) => String(n).replace(/\D/g, '').slice(-8);
  const contatos = String(cfg.pix_auto_contatos ?? '').split(/[,;\s]+/).filter(Boolean);
  return !contatos.length || contatos.some((n) => fim(n) && fim(n) === fim(contato));
}

// Valor que o cliente vai pagar: o total, ou 1 centavo a menos por pedido igual já esperando.
export function valorUnico(total, pendentes = []) {
  const usados = new Set(pendentes.map(centavos));
  let v = centavos(total);
  while (usados.has(v) && v > 1) v -= 1;
  return v / 100;
}

// pagamentos: resultados de /v1/payments/search; pedidos: {id, valor_total, criado_em, ...} esperando Pix;
// vistos: ids de pagamento já tratados. Devolve os pagamentos novos, cada um com o pedido casado (ou null).
export function casarPix(pagamentos = [], pedidos = [], vistos = []) {
  const ja = new Set(vistos.map(String));
  const usados = new Set();
  const novos = pagamentos
    .filter((p) => p && p.payment_method_id === 'pix' && p.status === 'approved' && !ja.has(String(p.id)))
    .sort((a, b) => new Date(a.date_approved ?? a.date_created) - new Date(b.date_approved ?? b.date_created));
  return novos.map((p) => {
    const quando = new Date(p.date_approved ?? p.date_created).getTime();
    const v = centavos(p.transaction_amount);
    const cand = pedidos.filter((o) => !usados.has(o.id) && centavos(o.valor_total) === v && new Date(o.criado_em).getTime() - FOLGA_MS <= quando);
    const pedido = cand.length === 1 ? cand[0] : null; // dois iguais (não devia acontecer): não chuta
    if (pedido) usados.add(pedido.id);
    return { id: String(p.id), valor: v / 100, quando: new Date(quando).toISOString(), pedido, ambiguo: cand.length > 1 };
  });
}

// Monta o SQL que grava tudo e as mensagens a enviar. d = {pedidos, eventos, textos, config, conversas}.
export function aplicarPix(casados, d) {
  const textos = d.textos ?? {};
  const cfg = d.config ?? {};
  const atendente = String(cfg.atendente_nome ?? '').trim();
  const evento = (id) => (d.eventos ?? []).find((e) => Number(e.id) === Number(id)) ?? null;
  const sql = [];
  const envios = [];
  const avisos = [];
  for (const x of casados) {
    const p = x.pedido;
    sql.push(`insert into app.pix_recebidos (id, valor, recebido_em, pedido_id) values (${lit(x.id)}, ${lit(x.valor)}, ${lit(x.quando)}, ${p ? Number(p.id) : 'null'}) on conflict do nothing`);
    if (!p) {
      // Valor errado: se só um cliente está esperando o Pix automático, quase certo que foi ele. Avisa os dois.
      const quando = new Date(x.quando).getTime();
      const esperando = (d.pedidos ?? []).filter((o) => o.pix_auto && new Date(o.criado_em).getTime() - FOLGA_MS <= quando);
      const o = !x.ambiguo && esperando.length === 1 ? esperando[0] : null;
      if (o) {
        const falas = falasBot(textos, 'pix_valor_diferente', estiloAmiga(cfg, o.contato_id), { atendente, valor: formatarPreco(x.valor), total: formatarPreco(o.valor_total) });
        const texto = falas.join('\n');
        sql.push(`insert into app.historico (canal, contato_id, direcao, texto) values (${lit(o.canal)}, ${lit(o.contato_id)}, 'out', ${lit(texto)})`);
        envios.push({ canal: o.canal, contato: o.contato_id, mensagens: falas.map((f) => ({ tipo: 'texto', texto: f })) });
        avisos.push(textoBot(textos, 'admin_pix_valor_diferente', { valor: formatarPreco(x.valor), total: formatarPreco(o.valor_total), pedido_id: o.id, canal: o.canal, contato: o.contato_id }));
      } else if ((d.pedidos ?? []).length || x.ambiguo) avisos.push(textoBot(textos, 'admin_pix_sem_pedido', { valor: formatarPreco(x.valor) }));
      continue;
    }
    const e = evento(p.evento_id);
    const vars = {
      atendente, pedido_id: p.id, canal: p.canal, contato: p.contato_id, quantidade: p.quantidade,
      evento: (e?.nome ?? '').trim() + (p.setor ? ` (${p.setor})` : ''), total: formatarPreco(p.valor_total),
      ticketeira: ticketeira(e), item_telefone: p.canal === 'instagram' ? '\n• Telefone com DDD' : '', pede_telefone: p.canal === 'instagram' ? ', e o telefone com DDD' : '',
    };
    const falas = falasBot(textos, 'pix_confirmado', estiloAmiga(cfg, p.contato_id), vars);
    const texto = falas.join('\n');
    const comprovante = lit(`pix-mp:${x.id}`);
    sql.push(`update app.pedidos set status='coletando_dados', comprovante_url=${comprovante}, atualizado_em=now() where id=${Number(p.id)} and status='aguardando_comprovante'`);
    sql.push(`update app.conversas set estado='coletando_dados', atualizado_em=now() where canal=${lit(p.canal)} and contato_id=${lit(p.contato_id)} and estado='aguardando_comprovante' and (contexto->>'pedido_id')::int=${Number(p.id)}`);
    sql.push(`insert into app.historico (canal, contato_id, direcao, texto) values (${lit(p.canal)}, ${lit(p.contato_id)}, 'out', ${lit(texto)})`);
    envios.push({ canal: p.canal, contato: p.contato_id, mensagens: falas.map((f) => ({ tipo: 'texto', texto: f })) });
    avisos.push(textoBot(textos, 'admin_pix_confirmado', vars));
  }
  // Um statement só (CTEs), como o core: o node Postgres roda tudo junto.
  return { sql: sql.length ? `with ${sql.map((s, i) => `p${i} as (${s})`).join(',\n')}\nselect 1 as ok` : 'select 1 as ok', envios, avisos };
}
