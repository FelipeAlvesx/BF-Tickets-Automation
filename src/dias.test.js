import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processar } from './estados.js';
import { diaPedido, maisEmConta } from './dias.js';

const ev = (id, nome, setores, precos, data) => ({ id, nome, ativo: true, preco: Math.min(...precos), setores, lotes: [{ nome: '', precos }], ticketeira: 'T', link_compra: 'https://x.com', data_evento: data });
const EVENTOS = [
  ev(15, 'Reveillon Destino ', ['28/12 Feminino', '28/12 Masculino', '29/12 Feminino', '29/12 Masculino', '31/12 Feminino', '31/12 Masculino'], [100, 150, 200, 250, 300, 350], '2026-12-28T16:00:00-03:00'),
  ev(17, 'Reveillon Praia do Forte', ['29/12 Open Bar', '30/12 Open Bar', '30/12 Double', 'Passaporte 3 dias'], [700, 750, 1300, 2800], '2026-12-29T16:00:00-03:00'),
  ev(18, 'Reveillon Sagrado', ['Pacote Masculino (27/12 a 02/01)', 'Dia 30/12'], [3000, 198], '2026-12-27T16:00:00-03:00'),
  ev(2, 'OBOÉ DE CARNAVAL', [], [266], '2027-02-03T21:00:00-03:00'),
];
const papo = (falas, estilo = 'todos') => {
  let conversa = { estado: 'inicio', contexto: {} };
  let r;
  for (const texto of falas) {
    r = processar({ canal: 'whatsapp', contato_id: '557188887777', nome: 'Ana', eventos: EVENTOS, textos: {}, config: { estilo_amiga: estilo }, historico: [], agora: '2026-12-23T20:00:00-03:00', texto, conversa });
    if (r.precisaLLM) return r;
    conversa = { estado: r.estado, contexto: r.contexto };
  }
  return { ...r, falas: r.mensagens.map((m) => m.texto).join('\n') };
};

test('diaPedido: jeitos de falar o dia', () => {
  assert.deepEqual(diaPedido('Tem dia 30 ai?'), { dia: 30, mes: null });
  assert.deepEqual(diaPedido('30/12'), { dia: 30, mes: 12 });
  assert.deepEqual(diaPedido('3 de fevereiro'), { dia: 3, mes: 2 });
  for (const t of ['quero 2', '2 ingressos', 'bom dia', 'dia 45']) assert.equal(diaPedido(t), null, t);
});

test('"tem dia 30?" lista só as festas do dia 30, e o número escolhe dessa lista', () => {
  const r = papo(['Tem dia 30 ai?']);
  assert.match(r.falas, /1 - Reveillon Praia do Forte — a partir de R\$ 750,00\n2 - Reveillon Sagrado/);
  assert.doesNotMatch(r.falas, /Destino|OBO/);
  const s = papo(['Tem dia 30 ai?', '2']);
  assert.equal(s.estado, 'escolhendo_qtd');
  assert.equal(s.contexto.setor, 'Dia 30/12');
});

test('dia que a festa não tem: avisa, mostra quem tem e os dias que existem', () => {
  const r = papo(['Destino dia 30 q eu to falando']);
  assert.match(r.falas, /Dia 30 eu não tenho ingresso pro Reveillon Destino/);
  assert.match(r.falas, /Reveillon Praia do Forte e Reveillon Sagrado/);
  assert.match(r.falas, /2 - 29\/12 — a partir de R\$ 200,00/);
  const s = papo(['Destino dia 30 q eu to falando', 'praia do forte entao']);
  assert.match(s.falas, /1 - 30\/12 Open Bar/);
  assert.doesNotMatch(s.falas, /29\/12/);
});

test('dia + tipo na mesma frase ou em passos', () => {
  assert.equal(papo(['destino dia 29 masculino']).contexto.setor, '29/12 Masculino');
  assert.equal(papo(['destino', '2', 'masculino']).contexto.setor, '29/12 Masculino');
  assert.equal(papo(['destino', '29', 'mulher']).contexto.setor, '29/12 Feminino');
  assert.equal(papo(['2 ingressos pro destino dia 29 masculino']).estado, 'escolhendo_pagamento');
});

test('festa de um dia só: diz a data certa e oferece', () => {
  const r = papo(['oboé dia 5']);
  assert.match(r.falas, /é só .*03\/02/);
  assert.match(r.falas, /Quer garantir/);
});

test('mais em conta: respeita o gênero e não empurra meia', () => {
  const o = [{ nome: '28/12 Feminino', preco: 1 }, { nome: '28/12 Masculino', preco: 5 }, { nome: '29/12 Masculino', preco: 9 }];
  assert.equal(maisEmConta(o, o[2]).nome, '28/12 Masculino');
  assert.equal(maisEmConta(o, o[2]).outroDia, true);
  assert.equal(maisEmConta([{ nome: 'Arena Meia', preco: 1 }, { nome: 'Arena Inteira', preco: 2 }], { nome: 'Arena Inteira', preco: 2 }), null);
});

test('ninguém ouve "setor"; vendedora desligada lista como antes', () => {
  assert.doesNotMatch(papo(['destino']).falas, /setor/i);
  const r = papo(['destino'], '');
  assert.doesNotMatch(r.falas, /setor/i);
  assert.match(r.falas, /6 - 31\/12 Masculino/);
});
