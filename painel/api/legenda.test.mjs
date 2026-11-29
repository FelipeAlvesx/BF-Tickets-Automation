import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pedidoLegenda, lerLegenda } from './legenda.mjs';

const eventos = [{ id: 3, nome: 'Pagode', data_evento: '2026-12-05T20:00:00-03:00' }];
const resp = (content, extra = {}, finish_reason = 'stop') => ({ choices: [{ finish_reason, message: { content, ...extra } }] });

test('legenda: pedido com a imagem, os eventos e o JSON fechado nos ids', () => {
  const p = pedidoLegenda({ modelo: 'm', imagem: 'https://x/a.jpg', eventos, eventoId: 3 });
  const [img, txt] = p.messages[1].content;
  assert.deepEqual(img, { type: 'image_url', image_url: { url: 'https://x/a.jpg' } });
  assert.match(txt.text, /3: Pagode \(05\/12\/2026\)[\s\S]*já escolhido: 3/);
  const s = p.response_format.json_schema.schema;
  assert.deepEqual(s.properties.evento_id.enum, [0, 3]);
  assert.deepEqual([s.additionalProperties, s.required], [false, ['evento_id', 'texto']]);
  assert.doesNotMatch(pedidoLegenda({ modelo: 'm', imagem: null, eventos, eventoId: 9 }).messages[1].content[0].text, /escolhido/);
});

test('legenda: lê o texto, descarta id fora da lista e recusa vira erro', () => {
  assert.deepEqual(lerLegenda(resp('{"evento_id":3,"texto":" Bora! {link} "}'), eventos), { texto: 'Bora! {link}', evento_id: 3 });
  assert.equal(lerLegenda(resp('{"evento_id":0,"texto":"oi"}'), eventos).evento_id, null);
  assert.throws(() => lerLegenda(resp('{"evento_id":0,'), eventos), /incompleta/);
  assert.throws(() => lerLegenda(resp('{"evento_id":0,"texto":"oi"}', {}, 'length'), eventos), /incompleta/);
  assert.throws(() => lerLegenda(resp(null, { refusal: 'não posso' }), eventos), /não quis/);
});

test('sem imagem: só o texto, com os dados do evento escolhido', () => {
  const p = pedidoLegenda({ modelo: 'm', imagem: null, eventos: [{ id: 3, nome: 'X', data_evento: '2026-12-01T22:00:00-03:00' }], eventoId: 3, dados: { lote: '2º lote', promo: '', atracoes: 'Fulano' } });
  const c = p.messages[1].content;
  assert.equal(c.length, 1);
  assert.match(c[0].text, /Evento já escolhido: 3\nDados do evento[^\n]*\nlote: 2º lote\natracoes: Fulano$/);
});
