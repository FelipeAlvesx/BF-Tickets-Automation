import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planoRedacao, historicoParaIA, deveRedigir, pedidoRedacao, aplicarRedacao, conferir, estiloAmiga, semRisadaNoPreco } from './redacao.js';
import { processar } from './estados.js';
import { pedidoLLM } from './extrator.js';

const resp = (blocos, finish_reason = 'stop', extra = {}) => ({ choices: [{ finish_reason, message: { content: JSON.stringify({ blocos }), ...extra } }] });
const pix = [
  { tipo: 'texto', texto: 'Fechou! Seu pedido:\n💰 Total: R$ 300,00\n\nA chave Pix vai aqui embaixo 👇' },
  { tipo: 'texto', texto: '111.444.777-35', fixa: 'chave Pix' },
  { tipo: 'texto', texto: 'Tá no nome de BF Tickets (Nubank).' },
  { tipo: 'texto', texto: 'Assim que pagar, me manda o comprovante 😉' },
];

test('plano: falas seguidas viram um bloco; mensagem fixa separa e fica no lugar', () => {
  const p = planoRedacao(pix);
  assert.deepEqual(p.map((x) => x.id ?? 'fixa'), [1, 'fixa', 2]);
  assert.equal(p[2].originais.length, 2);
});

test('conferir: aceita reescrita com os mesmos números, recusa o que muda o conteúdo', () => {
  const orig = 'Fechado: 2x Show (VIP) = R$ 300,00 (10% off no Pix).\nComo prefere pagar: no link (cartão) ou no Pix?';
  assert.equal(conferir(orig, ['Fechou! 2x Show (VIP) dá R$ 300,00 (10% off no Pix) 🎉', 'Prefere pagar no link (cartão) ou no Pix?']), null);
  assert.match(conferir(orig, ['Fechou! 2x Show dá R$ 300 (10% off).']), /sumiu o número 00/);
  assert.match(conferir(orig, ['2x Show = R$ 300,00 (10% off), em até 3x no cartão']), /número que não estava/);
  assert.match(conferir(orig, ['2x Show = 300,00 reais (10% off). Link ou Pix?']), /valor fora do formato/);
  assert.match(conferir('Aqui o link:', ['Aqui: https://golpe.com']), /link diferente/);
  assert.match(conferir('Oi! Quer ingresso?', ['Oi! Sou uma pessoa de verdade, quer ingresso?']), /humana/);
  assert.match(conferir('Pra qual evento?\n\n1 - Festa A (12/12)\n2 - Festa B (13/12)', ['Qual deles? Festa A (12/12) ou Festa B (13/12)? 1 2']), /faltou a opção 1/);
  assert.match(conferir('Oi', ['a', 'b', 'c', 'd']), /quantidade de balões/);
  assert.match(conferir('Oi {nome}', ['Oi {nome}!']), /variável/);
  const setores = 'Show (2º lote): qual setor?\n\n1 - Pista — R$ 90,00\n2 - VIP — R$ 180,00';
  assert.match(conferir(setores, ['Qual setor no Show?', '1 - Pista — R$ 90,00\n2 - VIP — R$ 180,00']), /sumiu o número 2/);
  assert.match(conferir('Show (sem taxa): qual setor?', ['Show: qual setor você quer?']), /sem taxa/);
  const oi = 'Oi, Ana! Aqui é Bia.\nTá procurando ingresso ou quer vender o seu?';
  assert.match(conferir(oi, ['Você já está falando com a gente por aqui 😊']), /sumiu a pergunta/);
  assert.match(conferir(oi, ['Já chamei alguém da equipe, tá?']), /chamou alguém/);
  assert.equal(conferir('Vou chamar alguém da equipe, só um instante!', ['Já vou chamar alguém da equipe pra você 🙏']), null);
});

test('aplicar: blocos aprovados reescritos, recusados com o texto padrão, fixa intacta no meio', () => {
  const r = aplicarRedacao(pix, resp([
    { id: 1, mensagens: ['Fechou! Total de R$ 300,00 🎉', 'A chave Pix vai aqui embaixo 👇'] },
    { id: 2, mensagens: ['Tá no nome de BF Tickets (Nubank), pode pagar em 2 vezes'] }, // inventou "2 vezes"
  ]));
  assert.deepEqual(r.mensagens.map((m) => m.texto), [
    'Fechou! Total de R$ 300,00 🎉', 'A chave Pix vai aqui embaixo 👇', '111.444.777-35',
    'Tá no nome de BF Tickets (Nubank).', 'Assim que pagar, me manda o comprovante 😉',
  ]);
  assert.match(r.problemas[0], /bloco 2: número que não estava no rascunho: 2/);
});

test('aplicar: IA recusou, cortou ou caiu = tudo com o texto padrão', () => {
  const um = [{ id: 1, mensagens: ['x'] }];
  const quebrado = { choices: [{ finish_reason: 'stop', message: { content: '{quebrado' } }] };
  for (const ruim of [null, {}, { error: { message: '401' } }, resp(um, 'content_filter'), resp(um, 'length'), resp(um, 'stop', { refusal: 'não posso' }), quebrado]) {
    const r = aplicarRedacao(pix, ruim);
    assert.deepEqual(r.mensagens.map((m) => m.texto), pix.map((m) => m.texto));
  }
});

test('histórico para a IA: CPF, e-mail e telefone mascarados; resposta com dados pessoais não vai', () => {
  const h = historicoParaIA([
    { direcao: 'in', texto: 'oi, meu zap é 71999998888' },
    { direcao: 'out', texto: 'Pra emitir, me manda: Nome completo, CPF e e-mail' },
    { direcao: 'in', texto: 'Ana Maria Souza\n529.982.247-25\nana@x.com' },
    { direcao: 'out', texto: 'Prontinho! Tá em validação.' },
    { direcao: 'in', texto: 'valeu! meu email é ana@x.com' },
    { direcao: 'humano', texto: 'Oi Ana, aqui é o João' },
  ]);
  assert.deepEqual(h, [
    'Cliente: oi, meu zap é [telefone]',
    'Você: Pra emitir, me manda: Nome completo, CPF e e-mail',
    'Você: Prontinho! Tá em validação.',
    'Cliente: valeu! meu email é [e-mail]',
    'Equipe (pessoa): Oi Ana, aqui é o João',
  ]);
  assert.ok(!JSON.stringify(h).includes('Ana Maria'), 'nome completo nunca vai para a IA');
});

test('quando humaniza: ligado por padrão; não na coleta de dados, nem quando só há mensagem fixa', () => {
  const ctx = { config: {}, conversa: { estado: 'escolhendo_qtd' } };
  assert.equal(deveRedigir(ctx, pix), true);
  assert.equal(deveRedigir({ ...ctx, config: { humanizar: 'false' } }, pix), false);
  assert.equal(deveRedigir({ ...ctx, conversa: { estado: 'coletando_dados' } }, pix), false);
  assert.equal(deveRedigir(ctx, [pix[1]]), false);
});

test('pedido à IA: persona no sistema, JSON estrito, sem raciocínio nem sampling, fixa marcada no lugar', () => {
  const b = pedidoRedacao({
    ctx: { canal: 'whatsapp', nome: 'Ana Souza', texto: 'pix, meu cpf 529.982.247-25', agora: '2026-11-27T23:40:00Z', config: { atendente_nome: 'Duda' },
      historico: [{ direcao: 'in', texto: 'oi' }, { direcao: 'out', texto: 'Oi, Ana!' }] },
    mensagens: pix, prompt: 'Você é {atendente}. Regras...', modelo: '',
  });
  assert.equal(b.model, 'gpt-6-luna', 'sem OPENAI_MODEL usa o padrão');
  assert.equal(b.reasoning_effort, 'none');
  assert.equal(b.response_format.json_schema.strict, true);
  assert.deepEqual(b.messages[0], { role: 'developer', content: 'Você é Duda. Regras...' });
  assert.equal(b.store, false);
  assert.ok(!('temperature' in b) && !('top_p' in b) && !('max_tokens' in b));
  const u = b.messages[1].content;
  assert.match(u, /sexta-feira.*20:40/, 'horário de Salvador');
  assert.match(u, /Primeiro contato: não/);
  assert.match(u, /\[bloco 1\][\s\S]*\[mensagem fixa: chave Pix — vai sozinha aqui\][\s\S]*\[bloco 2\]/);
  assert.match(u, /O cliente acabou de mandar:\npix, meu cpf \*\*\*\.982\.247-\*\*/);
  assert.ok(!u.includes('529.982.247-25'));
});

// A OpenAI recusa (400) schema estrito com objeto sem additionalProperties:false ou campo fora de required.
function estrito(s) {
  if (s?.type === 'object') {
    assert.equal(s.additionalProperties, false);
    assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
    Object.values(s.properties).forEach(estrito);
  }
  if (s?.items) estrito(s.items);
}

test('schemas do bot valem no modo estrito da OpenAI', () => {
  const extrator = pedidoLLM({ prompt: 'P', texto: 'oi', estado: 'inicio', eventos: [] });
  const redator = pedidoRedacao({ ctx: { config: {} }, mensagens: pix, prompt: 'P' });
  for (const b of [extrator, redator]) {
    assert.match(b.response_format.json_schema.name, /^[\w-]{1,64}$/);
    estrito(b.response_format.json_schema.schema);
  }
});

// ── roteiro mais humano (estados.js) ──
const CTX = { canal: 'whatsapp', contato_id: '5571999990000', nome: 'Ana', agora: '2026-11-12T12:00:00Z', textos: {},
  config: { pix_chave: 'pix@bf', pix_titular: 'BF', pix_banco: 'Nubank', bot_ligado: 'true', atendente_nome: 'Duda' },
  eventos: [{ id: 1, nome: 'Show', data_evento: '2026-12-20T22:00:00-03:00', preco: '50', link_compra: 'https://bf/show' }] };
const roda = (texto, conversa = null) => processar({ ...CTX, texto, conversa });

test('é robô? resposta honesta e fixa, com o nome da atendente; no meio do pedido repergunta', () => {
  const r = roda('vc é um robô?');
  assert.equal(r.mensagens[0].fixa, 'aviso de que é a assistente virtual');
  assert.match(r.mensagens[0].texto, /^Sou Duda, assistente virtual da BF Tickets/);
  const meio = roda('é robô?', { estado: 'escolhendo_qtd', contexto: { evento_id: 1, setor_i: 0 } });
  assert.match(meio.mensagens.map((m) => m.texto).join('\n'), /assistente virtual[\s\S]*Quantos ingressos/);
  assert.equal(meio.estado, 'escolhendo_qtd');
});

test('valeu depois da compra não reapresenta o bot; "oi" no meio do pedido não conta como erro', () => {
  const v = roda('valeu!');
  assert.deepEqual(v.mensagens.map((m) => m.texto), ['Imagina! Qualquer coisa é só chamar 😉']);
  const oi = roda('oi', { estado: 'escolhendo_qtd', contexto: { evento_id: 1, setor_i: 0 } });
  assert.match(oi.mensagens[0].texto, /Quantos ingressos/);
  assert.ok(!oi.contexto.falhas, 'sem contar falha');
});

test('boas-vindas sem menu numerado e com o nome da atendente; chave Pix e link saem fixos', () => {
  assert.match(roda('boa noite').mensagens[0].texto, /^Oi, Ana! Aqui é Duda, da BF Tickets/);
  const pagar = { estado: 'escolhendo_pagamento', contexto: { evento_id: 1, setor_i: 0, quantidade: 1, total: 50 } };
  assert.equal(roda('pix', pagar).mensagens.find((m) => m.texto === 'pix@bf').fixa, 'chave Pix');
  assert.equal(roda('link', pagar).mensagens.find((m) => m.texto === 'https://bf/show').fixa, 'link de compra');
});

test('estilo amiga: desligado por padrão, por número (com ou sem o 9) ou para todos', () => {
  assert.equal(estiloAmiga({}, '557188887777'), false);
  assert.equal(estiloAmiga({ estilo_amiga: '' }, '557188887777'), false);
  assert.equal(estiloAmiga({ estilo_amiga: '5571988887777' }, '557188887777'), true);
  assert.equal(estiloAmiga({ estilo_amiga: '5571988887777' }, '557188886666'), false);
  assert.equal(estiloAmiga({ estilo_amiga: 'todos' }, 'qualquer'), true);
});

test('risada sai do balão com preço, Pix ou link e fica nos outros', () => {
  assert.equal(semRisadaNoPreco('Dá R$ 360,00 kkkk'), 'Dá R$ 360,00');
  assert.equal(semRisadaNoPreco('Kkkk no Pix então?'), 'no Pix então?');
  assert.equal(semRisadaNoPreco('Levar a sogra é coragem kkkk'), 'Levar a sogra é coragem kkkk');
});
