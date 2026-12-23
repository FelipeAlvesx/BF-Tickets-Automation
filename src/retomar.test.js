import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processar } from './estados.js';
import { montarRetomada, sqlRetomar } from './retomar.js';

const eventos = [{ id: 1, nome: 'Festa A', ativo: true, preco: 100, data_evento: '2030-01-01T20:00:00Z', link_compra: 'https://x.com' }];
const fala = (texto, estado, contexto) => {
  const r = processar({ canal: 'whatsapp', contato_id: '557188887777', nome: 'Ana', eventos, textos: {}, config: { estilo_amiga: 'todos' }, historico: [], agora: '2029-01-01T12:00:00Z', texto, conversa: { estado, contexto } });
  return { ...r, falas: (r.mensagens ?? []).map((m) => m.texto).join('\n') };
};

test('"vou pensar" marca a volta; depois de já ter voltado, não marca de novo', () => {
  assert.equal(fala('vou pensar', 'escolhendo_qtd', { evento_id: 1, setor_i: 0 }).contexto.pensou_em, '2029-01-01T12:00:00.000Z');
  assert.equal(fala('vou pensar', 'inicio', { evento_id: 1, ofereceu: true, retomado_em: 'x' }).contexto.pensou_em, undefined);
  assert.equal(fala('cancelar', 'escolhendo_qtd', { evento_id: 1, pensou_em: 'x' }).contexto.pensou_em, undefined);
});

test('resposta à volta: sim retoma de onde parou, não encerra na boa', () => {
  const c = { evento_id: 1, setor_i: 0, quantidade: 2, ofereceu: true, retomado_em: 'x' };
  assert.equal(fala('consegui sim', 'inicio', c).estado, 'escolhendo_pagamento');
  const n = fala('nao deu certo irm', 'inicio', c);
  assert.match(n.falas, /sem problema/);
  assert.equal(n.estado, 'inicio');
});

test('montar: um balão por linha, sem preço, e nada quando não há cliente', () => {
  const r = montarRetomada({ clientes: [{ canal: 'whatsapp', contato_id: '557188887777', evento: 'Festa A ' }], textos: {} });
  assert.equal(r.envios[0].mensagens.length, 3);
  assert.equal(r.envios[0].mensagens[1].texto, 'Conseguiu decidir sobre o Festa A?');
  assert.doesNotMatch(r.sql, /R\$/);
  assert.deepEqual(montarRetomada({ clientes: [] }), { envios: [], sql: 'select 1 as ok' });
  assert.match(sqlRetomar(), /retomado_em/);
});
