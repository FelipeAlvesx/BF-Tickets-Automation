import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processar } from './estados.js';
import { conferir } from './redacao.js';
import { casarPix, aplicarPix } from './pix.js';
import { extrairDados } from './cpf.js';
import { eventosFalados } from './dias.js';

const AGORA = '2026-12-23T21:10:00-03:00';
const eventos = [
  { id: 15, nome: 'Reveillon Destino ', ticketeira: 'Ticketmaker', setores: ['26/12 Feminino', '26/12 Masculino', '27/12 Feminino', '27/12 Masculino', '28/12 Feminino', '28/12 Masculino'], lotes: [{ nome: 'a partir de R$ 332,50', precos: [332.5, 475, 902.5, 1235, 1045, 1615], sem_taxa: true }], promos: [], data_evento: '2026-12-26T16:00:00-03:00', local: 'Praia', link_compra: 'https://x.com/d', ativo: true },
  { id: 2, nome: 'OBOÉ DE CARNAVAL', ticketeira: 'Ticketmaker', setores: [], lotes: [{ nome: '', precos: [266] }], promos: [], data_evento: '2027-02-03T21:00:00-03:00', link_compra: 'https://x.com/o', ativo: true },
];
const config = { atendente_nome: 'Ana', estilo_amiga: 'todos', pix_auto: 'true', pix_auto_chave: 'CHAVE', pix_auto_titular: 'BF', parcelado_auto: 'true', infinitepay_handle: 'x', infinitepay_repasse_conta: 'true' };
const fala = (texto, estado, contexto, extra = {}) => {
  const r = processar({ canal: 'whatsapp', contato_id: '557188887777', nome: 'Lu', eventos, textos: {}, config, historico: [], agora: AGORA, texto, conversa: { estado, contexto }, ...extra }, {});
  return { ...r, falas: (r.mensagens ?? []).map((m) => m.texto).join('\n') };
};
const ESPERANDO = { evento_id: 15, setor: '26/12 Masculino', setor_i: 1, quantidade: 1, total: 475, pix_auto: true, pedido_id: 29 };

test('Pix automático: a foto não confirma nada e o pedido continua esperando o dinheiro', () => {
  const r = fala('', 'aguardando_comprovante', ESPERANDO, { midia: { tipo: 'imagem', ref: 'wa:1' } });
  assert.equal(r.estado, 'aguardando_comprovante');
  assert.equal(r.efeitos.atualizarPedido.status, undefined);
  assert.match(r.falas, /ainda não caiu/);
  assert.doesNotMatch(r.falas, /CPF|obrigada/);
  assert.match(r.acoes[0].mensagens[0].texto, /NÃO caiu/);
});

test('Pix de R$ 1 para pedido de R$ 475: não confirma, avisa o cliente e o admin', () => {
  const pedido = { id: 29, canal: 'whatsapp', contato_id: '557188887777', evento_id: 15, valor_total: 475, quantidade: 1, criado_em: '2026-12-23T21:08:01-03:00', pix_auto: true };
  const pg = [{ id: 1, payment_method_id: 'pix', status: 'approved', transaction_amount: 1, date_approved: '2026-12-23T20:09:33-04:00' }];
  const r = aplicarPix(casarPix(pg, [pedido], []), { pedidos: [pedido], eventos, textos: {}, config });
  assert.doesNotMatch(r.sql, /coletando_dados/);
  assert.match(r.envios[0].mensagens[0].texto, /R\$ 1,00.*R\$ 475,00/);
  assert.match(r.avisos[0], /NÃO foi confirmado/);
  const ok = aplicarPix(casarPix([{ ...pg[0], id: 2, transaction_amount: 475 }], [pedido], []), { pedidos: [pedido], eventos, textos: {}, config });
  assert.match(ok.sql, /coletando_dados/);
  assert.equal(ok.envios[0].mensagens.length, 3);
});

test('frase solta não vira nome do cliente', () => {
  assert.equal(extrairDados('confirma ai').nome, undefined);
  assert.equal(extrairDados('quando chega meu ingresso?').nome, undefined);
  assert.equal(extrairDados('Maria de Souza Lima').nome, 'Maria de Souza Lima');
});

test('sem menu numerado, do começo ao pagamento', () => {
  let r = fala('gostaria de comprar o reveillon destino', 'inicio', {});
  assert.match(r.falas, /26\/12, 27\/12 e 28\/12, a partir de R\$ 332,50/);
  const tudo = [r.falas];
  for (const t of ['quero ir no dia 26', 'opção masculino', 'somente 1', '1', 'no cartão']) { r = fala(t, r.estado, r.contexto); tudo.push(r.falas); if (r.estado === 'escolhendo_pagamento' && t === '1') break; }
  assert.match(tudo[1], /^Dia 26 tem Feminino por R\$ 332,50 e Masculino por R\$ 475,00/);
  assert.doesNotMatch(tudo.join('\n'), /^\d+ - /m);
  assert.equal(tudo.join('\n').match(/sem taxa/g).length, 1);
});

test('número solto: dia que existe é dia, o resto é quantidade', () => {
  const c = { evento_id: 15, menu: [[0, 1], [2, 3], [4, 5]] };
  assert.match(fala('27', 'escolhendo_setor', c).falas, /Dia 27 tem/);
  assert.equal(fala('2', 'escolhendo_setor', c).contexto.quantidade_pedida, 2);
});

test('pagamento: cartão pergunta qual; parcelado e site seguem', () => {
  const c = { ...ESPERANDO, pix_auto: undefined, pedido_id: undefined };
  const r = fala('no cartão', 'escolhendo_pagamento', c);
  assert.match(r.falas, /dois jeitos/);
  assert.equal(fala('parcelado', 'escolhendo_pagamento', r.contexto).estado, 'aguardando_cartao');
  assert.match(fala('pelo site da ticketmaker', 'escolhendo_pagamento', r.contexto).falas, /https:\/\/x\.com\/d/);
  assert.equal(fala('no pix mesmo', 'escolhendo_pagamento', c).estado, 'aguardando_comprovante');
});

test('reclamação com pedido feito chama gente; "ok" não repete o lembrete', () => {
  assert.equal(fala('Ta errado isso', 'aguardando_cartao', ESPERANDO).estado, 'humano');
  assert.match(fala('ok', 'aguardando_comprovante', ESPERANDO).falas, /Combinado/);
});

test('responde só o que foi perguntado e escolhe a festa pelo nome', () => {
  const r = fala('que horas começa o destino?', 'inicio', {});
  assert.match(r.falas, /às 16:00/);
  assert.doesNotMatch(r.falas, /R\$|https/);
  assert.equal(fala('destino', 'inicio', { perguntou_festa: true }).estado, 'escolhendo_setor');
  assert.match(eventosFalados(eventos, new Date(AGORA)), /Reveillon Destino \(começa 26\/12\) e Oboé de Carnaval \(03\/02\)/);
});

test('conferência: sem menu novo, sem trocar preços, sem dizer que o Pix caiu', () => {
  const o = 'Dia 26 tem Feminino por R$ 332,50 e Masculino por R$ 475,00\nQual você quer?';
  assert.equal(conferir(o, ['Dia 26 o feminino tá R$ 332,50 e o masculino R$ 475,00', 'Qual vc quer?']), null);
  assert.match(conferir(o, ['Dia 26 o feminino tá R$ 475,00 e o masculino R$ 332,50', 'Qual vc quer?']), /ordem/);
  assert.match(conferir('O Pix de R$ 475,00 ainda não caiu aqui', ['Recebi os R$ 475,00']), /não caiu/);
});
