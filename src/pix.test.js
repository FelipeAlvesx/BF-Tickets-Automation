import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pixAutoAtivo, valorUnico, casarPix, aplicarPix } from './pix.js';

test('pix automático só liga com a chave e nas festas escolhidas', () => {
  assert.equal(pixAutoAtivo({ pix_auto: 'true' }, 1), false);
  assert.equal(pixAutoAtivo({ pix_auto: 'true', pix_auto_chave: 'x' }, 1), true);
  assert.equal(pixAutoAtivo({ pix_auto: 'true', pix_auto_chave: 'x', pix_auto_eventos: '15, 18' }, 18), true);
  assert.equal(pixAutoAtivo({ pix_auto: 'true', pix_auto_chave: 'x', pix_auto_eventos: '15' }, 18), false);
  assert.equal(pixAutoAtivo({ pix_auto: 'false', pix_auto_chave: 'x' }, 18), false);
  const teste = { pix_auto: 'true', pix_auto_chave: 'x', pix_auto_contatos: '5571996594205' };
  assert.equal(pixAutoAtivo(teste, 18, '557196594205'), true); // sem o 9 também
  assert.equal(pixAutoAtivo(teste, 18, '5571988887777'), false);
});

test('valor repetido paga 1 centavo a menos, nunca mais', () => {
  assert.equal(valorUnico(150, []), 150);
  assert.equal(valorUnico(150, ['150.00']), 149.99);
  assert.equal(valorUnico(150, ['150.00', 149.99]), 149.98);
  assert.equal(valorUnico(150, ['149.99']), 150);
});

const pg = (id, valor, extra = {}) => ({ id, payment_method_id: 'pix', status: 'approved', transaction_amount: valor, date_approved: '2026-12-14T22:00:00Z', ...extra });
const pedido = (id, valor, extra = {}) => ({ id, valor_total: String(valor), criado_em: '2026-12-14T21:50:00Z', canal: 'whatsapp', contato_id: '5571999', quantidade: 1, evento_id: 1, ...extra });

test('casa o Pix com o pedido do valor exato', () => {
  const r = casarPix([pg(1, 150), pg(2, 149.99)], [pedido(10, 150), pedido(11, 149.99)]);
  assert.deepEqual(r.map((x) => x.pedido?.id), [10, 11]);
});

test('valor diferente (pagou a menos) não confirma', () => {
  const r = casarPix([pg(1, 100)], [pedido(10, 150)]);
  assert.equal(r[0].pedido, null);
});

test('não repete Pix já tratado, ignora recusado e Pix antes do pedido', () => {
  assert.equal(casarPix([pg(1, 150)], [pedido(10, 150)], ['1']).length, 0);
  assert.equal(casarPix([pg(1, 150, { status: 'pending' })], [pedido(10, 150)]).length, 0);
  assert.equal(casarPix([pg(1, 150, { date_approved: '2026-12-14T20:00:00Z' })], [pedido(10, 150)])[0].pedido, null);
});

test('dois pedidos iguais esperando: não chuta', () => {
  const r = casarPix([pg(1, 150)], [pedido(10, 150), pedido(11, 150)]);
  assert.equal(r[0].pedido, null);
  assert.equal(r[0].ambiguo, true);
});

test('valor errado com um só cliente esperando: avisa o cliente e o admin, sem confirmar', () => {
  const ped = pedido(10, 150, { pix_auto: true });
  const r = aplicarPix(casarPix([pg(1, 0.01)], [ped]), { pedidos: [ped], eventos: [], textos: {}, config: {} });
  assert.equal(r.envios.length, 1);
  assert.match(r.envios[0].mensagens[0].texto, /Pix de R\$ 0,01.*pedido é de R\$ 150,00/s);
  assert.match(r.avisos[0], /NÃO foi confirmado/);
  assert.doesNotMatch(r.sql, /coletando_dados/);
  // dois clientes esperando: não sabe de quem é, só o admin
  const dois = [ped, pedido(11, 90, { pix_auto: true })];
  const r2 = aplicarPix(casarPix([pg(1, 0.01)], dois), { pedidos: dois, eventos: [], textos: {}, config: {} });
  assert.equal(r2.envios.length, 0);
  assert.match(r2.avisos[0], /não bate com nenhum pedido/);
});

test('aplicar: grava, avisa o cliente e o admin', () => {
  const casados = casarPix([pg(1, 150), pg(2, 99)], [pedido(10, 150)]);
  const r = aplicarPix(casados, { pedidos: [pedido(10, 150)], eventos: [{ id: 1, nome: 'Festa', ticketeira: 'Sympla' }], textos: {}, config: {} });
  assert.equal(r.envios.length, 1);
  assert.equal(r.envios[0].contato, '5571999');
  assert.match(r.envios[0].mensagens[0].texto, /Pix recebido/);
  assert.equal(r.avisos.length, 2); // confirmado + Pix sem pedido
  assert.match(r.sql, /^with p0 as \(insert into app\.pix_recebidos/);
  assert.match(r.sql, /status='coletando_dados'/);
});
