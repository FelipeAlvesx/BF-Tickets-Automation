import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parceladoAtivo, corpoLink, urlDaResposta, planejarCartao, aplicarCartao } from './cartao.js';

const CFG = { parcelado_auto: 'true', infinitepay_handle: '$bf-teste', infinitepay_chave_ok: 'true', atendente_nome: 'Ana' };
const EVENTOS = [{ id: 2, nome: 'Oboé de Carnaval', ticketeira: 'Ticketmaker' }];
const PEDIDO = { id: 31, canal: 'whatsapp', contato_id: '5571999990000', evento_id: 2, quantidade: 1, valor_total: '200.00', setor: 'Pista' };

test('parceladoAtivo respeita chave, festas e números', () => {
  assert.equal(parceladoAtivo(CFG, 2, '5571999990000'), true);
  assert.equal(parceladoAtivo({ ...CFG, parcelado_auto: 'false' }, 2, 'x'), false);
  assert.equal(parceladoAtivo({ ...CFG, infinitepay_handle: '' }, 2, 'x'), false);
  assert.equal(parceladoAtivo({ ...CFG, infinitepay_chave_ok: '' }, 2, 'x'), false); // trava: sem chave nao oferece
  assert.equal(parceladoAtivo({ ...CFG, parcelado_eventos: '15' }, 2, 'x'), false);
  assert.equal(parceladoAtivo({ ...CFG, parcelado_contatos: '557199990000' }, 2, '5571999990000'), true); // com ou sem o 9
  assert.equal(parceladoAtivo({ ...CFG, parcelado_contatos: '5571888887777' }, 2, '5571999990000'), false);
});

test('corpo do link: valor em centavos, handle sem $, webhook e telefone', () => {
  const b = corpoLink(PEDIDO, EVENTOS[0], CFG, 'https://x/pagamento/infinitepay/seg');
  assert.equal(b.handle, 'bf-teste');
  assert.equal(b.order_nsu, 'bf-31');
  assert.deepEqual(b.items, [{ quantity: 1, price: 20000, description: '🎟 1 ingresso · Oboé de Carnaval (Pista) · BF Tickets · pedido #31' }]);
  assert.equal(b.redirect_url, undefined); // sem robo_numero, sem volta pro zap
  const z = corpoLink({ ...PEDIDO, quantidade: 2 }, EVENTOS[0], { ...CFG, robo_numero: '+55 71 8129-2892' }, null);
  assert.match(z.items[0].description, /^🎟 2 ingressos · /);
  assert.equal(z.redirect_url, `https://wa.me/557181292892?text=${encodeURIComponent('Paguei o pedido #31 💳')}`);
  assert.equal(b.webhook_url, 'https://x/pagamento/infinitepay/seg');
  assert.deepEqual(b.customer, { phone_number: '+5571999990000' });
  assert.deepEqual(b.options, { assured_installments: 0, single_payment: true, require_delivery_address: false }); // trava + sem endereço
  const n = corpoLink({ ...PEDIDO, nome_contato: 'Ana Paula' }, EVENTOS[0], CFG, null);
  assert.deepEqual(n.customer, { name: 'Ana Paula', phone_number: '+5571999990000' });
  assert.deepEqual(corpoLink({ ...PEDIDO, nome_contato: '🔥 Ana 🔥' }, EVENTOS[0], CFG, null).customer, { phone_number: '+5571999990000' });
  assert.deepEqual(corpoLink({ ...PEDIDO, canal: 'instagram', contato_id: '99', nome_contato: 'Bruno' }, EVENTOS[0], CFG, null).customer, { name: 'Bruno' });
});

test('urlDaResposta acha a URL com nomes diferentes', () => {
  assert.equal(urlDaResposta({ url: 'https://checkout.infinitepay.io/bf/abc' }), 'https://checkout.infinitepay.io/bf/abc');
  assert.equal(urlDaResposta({ data: { link: 'https://pay.infinitepay.io/x' } }), 'https://pay.infinitepay.io/x');
  assert.equal(urlDaResposta({ foo: { bar: 'veja https://checkout.infinitepay.io/z' } }), 'https://checkout.infinitepay.io/z');
  assert.equal(urlDaResposta({ error: 'external_checkout_not_enabled' }), null);
});

test('link criado vai pro cliente; falha avisa o admin uma vez', () => {
  const d = { config: CFG, eventos: EVENTOS, textos: {}, novos: [PEDIDO, { ...PEDIDO, id: 32 }], avisos: [] };
  const planos = planejarCartao(d, 'https://x/h');
  assert.equal(planos.length, 2);
  assert.equal(planos[0].rota, 'links');
  assert.notEqual(planejarCartao(d, 'https://x/h', false)[0].rota, 'links'); // trava: sem chave e sem repasse da conta, nao cria
  // sem chave, mas com a conta em "Repassar todas as taxas": cria, sem as opcoes (que exigem a chave)
  const conta = planejarCartao({ ...d, config: { ...CFG, infinitepay_chave_ok: 'false', infinitepay_repasse_conta: 'true' } }, 'https://x/h', false);
  assert.equal(conta[0].rota, 'links');
  assert.equal(conta[0].body.options, undefined);
  assert.equal(parceladoAtivo({ ...CFG, infinitepay_chave_ok: 'false', infinitepay_repasse_conta: 'true' }, 2, '5571999990000'), true);
  const r = aplicarCartao(planos, [{ url: 'https://checkout.infinitepay.io/bf/abc' }, { error: 'external_checkout_not_enabled' }], d);
  assert.match(r.sql, /insert into app\.cartao_links \(pedido_id, order_nsu, url\) values \(31, 'bf-31', 'https:\/\/checkout\.infinitepay\.io\/bf\/abc'\)/);
  assert.match(r.sql, /insert into app\.cartao_links \(pedido_id, order_nsu, erro\) values \(32/);
  assert.equal(r.envios[0].mensagens[1].texto, 'https://checkout.infinitepay.io/bf/abc');
  assert.match(r.envios[0].mensagens[0].texto, /R\$ 200,00 no cartão/);
  assert.match(r.envios[1].mensagens[0].texto, /probleminha/);
  assert.equal(r.avisos.length, 1);
  assert.match(r.avisos[0], /external_checkout_not_enabled/);
});

test('pagamento conferido confirma o pedido; não pago ou valor errado não confirma', () => {
  const link = (id) => ({ pedido_id: id, order_nsu: `bf-${id}`, transaction_nsu: `t${id}`, slug: `s${id}`, pedido: { ...PEDIDO, id } });
  const d = { config: CFG, eventos: EVENTOS, textos: {}, novos: [], avisos: [link(31), link(32), link(33)] };
  const planos = planejarCartao(d, null);
  assert.deepEqual(planos[0].body, { handle: 'bf-teste', order_nsu: 'bf-31', transaction_nsu: 't31', slug: 's31' });
  const r = aplicarCartao(planos, [
    { success: true, paid: true, amount: 20000, paid_amount: 21460, installments: 6, capture_method: 'credit_card' },
    { success: true, paid: false },
    { success: true, paid: true, amount: 100, paid_amount: 100, installments: 1 },
  ], d);
  assert.match(r.sql, /update app\.pedidos set status='coletando_dados', comprovante_url='infinitepay:t31'/);
  assert.match(r.sql, /estado='aguardando_cartao'/);
  assert.match(r.sql, /update app\.cartao_links set checado_em=now\(\) where pedido_id=32/);
  assert.doesNotMatch(r.sql, /where id=33 and status/);
  assert.equal(r.envios.length, 1);
  assert.match(r.envios[0].mensagens[0].texto, /Pagamento no cartão recebido/);
  assert.match(r.avisos[0], /pedido #31[\s\S]*6x; cliente pagou R\$ 214,60/);
  assert.match(r.avisos[1], /pedido #33 foi pago, mas a cobrança foi de R\$ 1,00/);
});
