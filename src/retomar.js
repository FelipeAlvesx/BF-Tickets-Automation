// A Ana volta UMA vez no dia seguinte com quem disse "vou pensar" e não comprou.
// Config retomar_auto: vazio = desligado; números = só esses contatos (teste); "todos" = todo mundo.
// A reserva (retomado_em) é gravada na mesma consulta que escolhe os clientes, antes do envio: se o envio
// falhar, ela não tenta de novo. Melhor perder uma mensagem do que mandar duas.

import { textoBot } from './templates.js';
import { lit } from './sql.js';

// Entre 18 h e 40 h depois do "vou pensar", das 10h às 19h (Bahia). `agora` só muda nos testes.
export function sqlRetomar(agora = 'now()') {
  return `with alvo as (
  select c.canal, c.contato_id, e.nome as evento
  from app.conversas c
  join app.eventos e on e.id = (c.contexto->>'evento_id')::int and e.ativo and e.data_evento > ${agora}
  cross join (select coalesce((select valor from app.config where chave = 'retomar_auto'), '') as quem,
    coalesce((select valor from app.config where chave = 'bot_ligado'), 'true') as ligado) cfg
  where c.contexto ? 'pensou_em' and not c.contexto ? 'retomado_em'
    and cfg.ligado <> 'false'
    and (cfg.quem = 'todos' or exists (select 1 from regexp_split_to_table(cfg.quem, '[,; ]+') n where length(n) >= 8 and right(n, 8) = right(c.contato_id, 8)))
    and extract(hour from ${agora} at time zone 'America/Bahia') between 10 and 18
    and (c.contexto->>'pensou_em')::timestamptz between ${agora} - interval '40 hours' and ${agora} - interval '18 hours'
    and c.estado in ('inicio', 'escolhendo_evento', 'escolhendo_setor', 'escolhendo_qtd', 'escolhendo_pagamento')
    and c.atualizado_em < ${agora} - interval '3 hours'
    and (c.pausado_ate is null or c.pausado_ate < ${agora})
    -- alguém da equipe já falou com ele, ou ele já fez pedido: não volta
    and not exists (select 1 from app.historico h where h.canal = c.canal and h.contato_id = c.contato_id
      and h.direcao = 'humano' and h.criado_em >= (c.contexto->>'pensou_em')::timestamptz)
    and not exists (select 1 from app.pedidos p where p.canal = c.canal and p.contato_id = c.contato_id
      and p.criado_em >= (c.contexto->>'pensou_em')::timestamptz)
    -- Instagram: a Meta só deixa responder até 24 h depois da última mensagem do cliente
    and (c.canal = 'whatsapp' or exists (select 1 from app.historico h where h.canal = c.canal and h.contato_id = c.contato_id
      and h.direcao = 'in' and h.criado_em > ${agora} - interval '23 hours'))
  order by c.atualizado_em limit 10
), feito as (
  update app.conversas c set estado = 'inicio', atualizado_em = ${agora},
    contexto = (c.contexto - 'pensou_em' - 'menu' - 'menu_ev') || jsonb_build_object('retomado_em', ${agora}, 'ofereceu', true)
  from alvo where c.canal = alvo.canal and c.contato_id = alvo.contato_id and c.contexto ? 'pensou_em'
  returning c.canal, c.contato_id, alvo.evento
)
select (select coalesce(jsonb_agg(to_jsonb(feito)), '[]') from feito) as clientes,
  (select coalesce(jsonb_object_agg(chave, texto), '{}') from app.mensagens where chave = 'retomar_cliente') as textos`;
}

// Resultado da consulta -> o que gravar no histórico e o que enviar (cada linha do texto é um balão).
export function montarRetomada(d) {
  const envios = (d?.clientes ?? []).map((c) => ({
    canal: c.canal, contato: c.contato_id,
    mensagens: textoBot(d.textos, 'retomar_cliente', { evento: String(c.evento).trim() }).split('\n').map((s) => s.trim()).filter(Boolean).map((texto) => ({ tipo: 'texto', texto })),
  }));
  const linhas = envios.flatMap((e) => e.mensagens.map((m) => `(${lit(e.canal)}, ${lit(e.contato)}, 'out', ${lit(m.texto)})`));
  return { envios, sql: linhas.length ? `insert into app.historico (canal, contato_id, direcao, texto) values ${linhas.join(', ')}` : 'select 1 as ok' };
}
