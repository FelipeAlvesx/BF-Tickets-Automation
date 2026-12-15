import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { variantesNumero, normalizarEvolution, chamadasEvolution, normalizarManychat, respostaManychat, sendContentManychat, descreverFalha, normalizarInstagram, chamadasInstagram, descreverFalhaInstagram, chaveIdInstagram } from './canais.js';

const fx = (n) => JSON.parse(readFileSync(new URL(`../tests/fixtures/${n}.json`, import.meta.url)));

test('Evolution: texto, imagem, pdf, fromMe, grupo, @lid', () => {
  assert.deepEqual(normalizarEvolution(fx('evolution-texto')), { id: 'TXT001', contato_id: '5571999990001', nome: 'Ana Souza', texto: 'oi', midia: null, fromMe: false });
  const img = normalizarEvolution(fx('evolution-imagem'));
  assert.equal(img.midia.tipo, 'imagem');
  assert.equal(img.midia.ref, 'wa:IMG001');
  assert.ok(img.midia.base64.startsWith('/9j/'));
  const pdf = normalizarEvolution(fx('evolution-pdf'));
  assert.deepEqual([pdf.midia.tipo, pdf.midia.mimetype, pdf.midia.fileName], ['documento', 'application/pdf', 'comprovante.pdf']);
  assert.equal(normalizarEvolution(fx('evolution-fromme')).fromMe, true);
  assert.equal(normalizarEvolution(fx('evolution-grupo')), null);
  assert.equal(normalizarEvolution(fx('evolution-lid')).contato_id, '5571999990002');
  assert.equal(normalizarEvolution({ event: 'connection.update' }), null);
  assert.equal(normalizarEvolution({ event: 'messages.upsert', data: { key: { remoteJid: '1@s.whatsapp.net', id: 'R' }, message: { reactionMessage: {} } } }), null);
});

test('Evolution: chamadas com digitando proporcional', () => {
  const [t, i, d] = chamadasEvolution('5571', [{ tipo: 'texto', texto: 'oi' }, { tipo: 'imagem', url: 'https://x/a.jpg', texto: 'arte' }, { tipo: 'documento', base64: 'JVB', mimetype: 'application/pdf', texto: 'pdf' }]);
  assert.equal(t.endpoint, 'sendText');
  assert.ok(t.body.delay >= 1060 && t.body.delay <= 1760, 'digitando ~1 s + 30 ms por letra + variação');
  assert.equal(i.body.mediatype, 'image');
  assert.equal(i.body.media, 'https://x/a.jpg');
  assert.equal(d.body.fileName, 'comprovante.pdf');
  assert.ok(chamadasEvolution('1', [{ tipo: 'texto', texto: 'x'.repeat(999) }])[0].body.delay <= 6700, 'texto longo para em ~6 s');
});

test('ManyChat: entrada, comprovante e resposta v2', () => {
  assert.deepEqual(normalizarManychat(fx('manychat-texto')), { contato_id: '987654321', nome: 'Bia Lima', texto: 'quero 2 ingressos pro pagode', midia: null });
  const c = normalizarManychat(fx('manychat-comprovante'));
  assert.equal(c.midia.tipo, 'imagem');
  assert.match(c.midia.url, /lookaside/);
  assert.equal(normalizarManychat({}), null);
  const r = respostaManychat([{ tipo: 'texto', texto: 'a' }, { tipo: 'imagem', url: 'https://i', texto: 'b' }], 'aguardando_comprovante');
  assert.equal(r.version, 'v2');
  assert.equal(r.content.type, 'instagram');
  assert.deepEqual(r.content.messages, [{ type: 'text', text: 'a' }, { type: 'image', url: 'https://i' }, { type: 'text', text: 'b' }]);
  assert.deepEqual(r.content.actions, [{ action: 'set_field_value', field_name: 'estado', value: 'aguardando_comprovante' }, { action: 'unset_field_value', field_name: 'comprovante_url' }]);
  const full = normalizarManychat({ id: '77', name: 'Bia', last_input_text: 'oi', custom_fields: { comprovante_url: 'https://lookaside.fbsbx.com/x.jpg' } });
  assert.deepEqual([full.contato_id, full.nome, full.texto, full.midia.tipo], ['77', 'Bia', 'oi', 'imagem']);
  assert.equal(respostaManychat(Array(15).fill({ tipo: 'texto', texto: 'x' })).content.messages.length, 10);
  assert.deepEqual(sendContentManychat('42', [{ tipo: 'texto', texto: 'ok' }]), { subscriber_id: 42, data: { version: 'v2', content: { type: 'instagram', messages: [{ type: 'text', text: 'ok' }] } } });
});

test('Instagram oficial: texto, imagem, eco, postback e o que ignorar', () => {
  const IG = '17841447107767414';
  const ev = (message, extra = {}) => ({ sender: { id: '901' }, recipient: { id: IG }, timestamp: 1, message, ...extra });
  assert.deepEqual(normalizarInstagram(ev({ mid: 'm1', text: ' quero 2 ' }), IG), { id: 'm1', contato_id: '901', nome: null, texto: 'quero 2', midia: null, fromMe: false });
  const img = normalizarInstagram(ev({ mid: 'm2', attachments: [{ type: 'image', payload: { url: 'https://lookaside.fbsbx.com/ig/x.jpg' } }] }), IG);
  assert.deepEqual([img.texto, img.midia.tipo, img.midia.url], ['', 'imagem', 'https://lookaside.fbsbx.com/ig/x.jpg']);
  const eco = normalizarInstagram({ sender: { id: IG }, recipient: { id: '901' }, timestamp: 2, message: { mid: 'm3', text: 'oi', is_echo: true } }, IG);
  assert.deepEqual([eco.fromMe, eco.contato_id], [true, '901']);
  assert.equal(normalizarInstagram(ev({ mid: 'm4', text: 'x', is_deleted: true }), IG), null);
  assert.equal(normalizarInstagram(ev({ mid: 'm5', attachments: [{ type: 'share', payload: { url: 'https://p' } }] }), IG), null);
  assert.equal(normalizarInstagram(ev(undefined, { read: { mid: 'm1' } }), IG), null);
  assert.equal(normalizarInstagram(ev({ mid: 'm6', attachments: [{ type: 'audio', payload: { url: 'https://a' } }] }), IG).midia.tipo, 'audio');
  assert.equal(normalizarInstagram(ev(undefined, { postback: { mid: 'p1', title: 'Comprar' } }), IG).texto, 'Comprar');
  assert.equal(normalizarInstagram({}, IG), null);
  assert.equal(normalizarInstagram(ev({ mid: 'm7', text: 'oi' }, { _nome: 'Bia Lima (@bialima)' }), IG).nome, 'Bia Lima (@bialima)');
});

test('Instagram oficial: id do envio e id do eco viram a mesma chave', () => {
  // Mesmo formato dos ids reais de 14/12/2026: resposta do POST /messages ("new_") e eco do webhook.
  const b64 = (s) => Buffer.from(s).toString('base64');
  const meio = 'item:1:IGMessageID:17841447107767414:340282366841710301244260312976930587032:33154061577074424177573261396148224';
  assert.equal(chaveIdInstagram(b64('new_ig_dm_' + meio)), 'ig:33154061577074424177573261396148224');
  assert.equal(chaveIdInstagram(b64('ig_dm_' + meio)), chaveIdInstagram(b64('new_ig_dm_' + meio)));
  assert.equal(chaveIdInstagram('3EB05A0962C6160DDCA189'), '3EB05A0962C6160DDCA189', 'id do WhatsApp fica igual');
});

test('Instagram oficial: chamadas e alerta legível', () => {
  const c = chamadasInstagram('901', [{ tipo: 'texto', texto: 'a' }, { tipo: 'imagem', url: 'https://i/x.jpg', texto: 'arte' }, { tipo: 'documento', base64: 'JVB', texto: 'pdf' }]);
  assert.deepEqual(c, [
    { recipient: { id: '901' }, message: { text: 'a' } },
    { recipient: { id: '901' }, message: { attachment: { type: 'image', payload: { url: 'https://i/x.jpg' } } } },
    { recipient: { id: '901' }, message: { text: 'arte' } },
    { recipient: { id: '901' }, message: { text: 'pdf' } },
  ]);
  assert.equal(chamadasInstagram('1', [{ tipo: 'texto', texto: 'x'.repeat(2500) }]).length, 3, 'corta em 1000 caracteres');
  assert.equal(chamadasInstagram('1', [{ tipo: 'texto', texto: '  ' }]).length, 0);
  assert.match(descreverFalhaInstagram(c[0], { error: { message: 'x', code: 10, error_subcode: 2534022 } }), /^texto no Instagram para 901: passou de 24 h/);
  assert.match(descreverFalhaInstagram(c[1], { error: { message: 'Invalid OAuth', code: 190 } }), /^imagem no Instagram para 901: o token/);
});

test('número BR: com e sem o 9 extra são o mesmo contato', () => {
  assert.ok(variantesNumero('557197071909').includes('5571997071909'));
  assert.ok(variantesNumero('5571997071909').includes('557197071909'));
  assert.deepEqual(variantesNumero('5511987654321'), ['5511987654321', '551187654321']);
  assert.deepEqual(variantesNumero('123456789012345'), ['123456789012345']); // @lid ou outro país: só ele mesmo
});

test('descreverFalha: alerta legível em vez de "[object Object]"', () => {
  const img = { endpoint: 'sendMedia', body: { number: '5571997071909', mediatype: 'image', media: 'https://x/a.png' } };
  const evo400 = { error: { message: '400 - "{\\"status\\":400,\\"error\\":\\"Bad Request\\",\\"response\\":{\\"message\\":[\\"[object Object]\\"]}}"' } };
  assert.match(descreverFalha(img, evo400), /^imagem para 5571997071909: o WhatsApp não aceitou o envio/);
  assert.match(descreverFalha({ endpoint: 'sendText', body: { number: '1203@g.us' } }, { error: { message: 'timeout of 30000ms exceeded' } }), /^texto para o grupo: a Evolution não respondeu a tempo/);
  assert.match(descreverFalha(img, { error: { message: '500 - Input buffer contains unsupported image format' } }), /não consegui abrir a imagem https:\/\/x\/a\.png/);
});

test('resposta a story do Instagram vira midia resposta_story', () => {
  const ev = { sender: { id: '55' }, recipient: { id: '99' }, timestamp: 1, message: { mid: 'm1', text: 'que festa!', reply_to: { story: { url: 'https://cdn.example/s.jpg', id: '7' } } } };
  const n = normalizarInstagram(ev, '99');
  assert.equal(n.texto, 'que festa!');
  assert.deepEqual(n.midia, { tipo: 'resposta_story', url: 'https://cdn.example/s.jpg' });
});
