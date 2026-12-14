import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { assinaturaValida, desafio, eventosInstagram } from './meta.mjs';

test('assinatura da Meta: aceita a certa e recusa o resto', () => {
  const cru = Buffer.from('{"object":"instagram","entry":[{"id":"1","messaging":[{"message":{"text":"ação"}}]}]}');
  const ok = 'sha256=' + createHmac('sha256', 's3gr3do').update(cru).digest('hex');
  assert.equal(assinaturaValida(cru, ok, 's3gr3do'), true);
  assert.equal(assinaturaValida(cru, ok.toUpperCase().replace('SHA256=', 'sha256='), 's3gr3do'), true);
  assert.equal(assinaturaValida(cru, ok, 'outro'), false);
  assert.equal(assinaturaValida(Buffer.from(cru.toString() + ' '), ok, 's3gr3do'), false, 'corpo mexido');
  assert.equal(assinaturaValida(cru, undefined, 's3gr3do'), false);
  assert.equal(assinaturaValida(cru, 'sha256=abc', 's3gr3do'), false);
  assert.equal(assinaturaValida(cru, ok, ''), false, 'sem segredo configurado, nada passa');
});

test('confirmação da URL', () => {
  const p = (s) => new URLSearchParams(s);
  assert.equal(desafio(p('hub.mode=subscribe&hub.verify_token=abc&hub.challenge=123'), 'abc'), '123');
  assert.equal(desafio(p('hub.mode=subscribe&hub.verify_token=x&hub.challenge=123'), 'abc'), null);
  assert.equal(desafio(p('hub.mode=subscribe&hub.verify_token=&hub.challenge=123'), ''), null);
});

test('eventos: um por mensagem, só do Instagram', () => {
  const corpo = { object: 'instagram', entry: [{ id: '1', messaging: [{ a: 1 }, { b: 2 }] }, { id: '1', messaging: [{ c: 3 }] }, { id: '1', changes: [] }] };
  assert.deepEqual(eventosInstagram(corpo), [{ a: 1 }, { b: 2 }, { c: 3 }]);
  assert.deepEqual(eventosInstagram({ object: 'page', entry: [{ messaging: [{ a: 1 }] }] }), []);
  assert.deepEqual(eventosInstagram(null), []);
});
