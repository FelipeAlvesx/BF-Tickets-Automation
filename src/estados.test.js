import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processar, lerValor } from './estados.js';
import { sqlGravar, lit } from './sql.js';
import { opcaoFalada } from './extrator.js';
import { intencaoGlobal as intencaoGlobalTeste } from './extrator.js';
import { processar as processarTeste } from './estados.js';

const EVENTOS = [
  { id: 1, nome: 'Festival Verão Bahia', data_evento: '2026-12-20T22:00:00-03:00', local: 'Arena Fonte Nova', link_compra: 'https://bf.example/verao', preco: '150.00', ticketeira: 'Ticketmaker' },
  { id: 2, nome: 'Pagode do Rio Vermelho', data_evento: '2026-12-05T20:00:00-03:00', local: 'Largo da Mariquita', link_compra: 'https://bf.example/pagode', preco: '60' },
];
const CONFIG = { pix_chave: 'pix@bf.example', pix_titular: 'BF Tickets', pix_banco: 'Nubank', pausa_humano_horas: '12', bot_ligado: 'true' };
const AGORA = '2026-11-12T12:00:00.000Z';

// Simula uma conversa: aplica cada mensagem no estado devolvido pela anterior.
function conversa(entradas, { eventos = EVENTOS, llm, config = CONFIG, extra = {} } = {}) {
  let conv = null;
  const saidas = [];
  for (const e of entradas) {
    const ctx = { canal: 'whatsapp', contato_id: '5571999990000', nome: 'Ana Souza', agora: AGORA, eventos, config, textos: {}, conversa: conv, ...extra, ...(typeof e === 'string' ? { texto: e } : e) };
    let r = processar(ctx);
    if (r.precisaLLM) r = processar(ctx, llm ? llm(ctx) : {});
    saidas.push(r);
    conv = { estado: r.estado, contexto: { ...r.contexto, ...(r.efeitos.novoPedido ? { pedido_id: 42 } : {}) }, pausado_ate: r.pausado_ate, atualizado_em: AGORA };
  }
  return saidas;
}
const textos = (r) => r.mensagens.map((m) => m.texto).join('\n');
const respostaLLM = (json) => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(json) } }] });

test('Pix automático: chave do Mercado Pago e 1 centavo a menos se já tem pedido igual esperando', () => {
  const config = { ...CONFIG, pix_auto: 'true', pix_auto_chave: 'mp@bf.example', pix_auto_titular: 'Guilherme', pix_auto_eventos: '1' };
  const s = conversa(['1', '1', '2', 'pix', 'já paguei'], { config, extra: { pix_pendentes: ['300.00'] } });
  assert.equal(s[3].efeitos.novoPedido.valor_total, 299.99);
  assert.equal(s[3].mensagens[1].texto, 'mp@bf.example');
  assert.match(textos(s[3]), /exatamente R\$ 299,99/);
  assert.match(textos(s[4]), /assim que o Pix de R\$ 299,99 cair/);
  // Festa fora da lista: segue o Pix de sempre
  const o = conversa(['1', '2', '1', 'pix'], { config, extra: { pix_pendentes: [] } });
  assert.equal(o[3].mensagens[1].texto, 'pix@bf.example');
});

test('fluxo Pix completo', () => {
  const s = conversa(['oi', '1', '1', '2', 'pix', { midia: { tipo: 'imagem', mimetype: 'image/jpeg', ref: 'wa:ABC' } }, 'Ana Maria Souza\n529.982.247-25\nana@exemplo.com', 'e aí?']);
  assert.equal(s[0].estado, 'inicio');
  assert.match(textos(s[0]), /Oi, Ana!/);
  assert.equal(s[1].estado, 'escolhendo_evento');
  assert.equal(s[2].estado, 'escolhendo_qtd');
  assert.match(textos(s[2]), /Festival Verão Bahia tá R\$ 150,00/);
  assert.equal(s[3].estado, 'escolhendo_pagamento');
  assert.match(textos(s[3]), /2x Festival Verão Bahia = R\$ 300,00/);
  // Pix: resumo, chave isolada, instrução
  assert.equal(s[4].estado, 'aguardando_comprovante');
  assert.deepEqual(s[4].efeitos.novoPedido, { evento_id: 1, quantidade: 2, valor_total: 300, forma: 'pix', status: 'aguardando_comprovante' });
  assert.equal(s[4].mensagens.length, 3);
  assert.equal(s[4].mensagens[1].texto, 'pix@bf.example');
  // comprovante -> admin com mídia + resumo
  // comprovante -> pede todos os dados numa mensagem só, com a ticketeira do evento
  assert.equal(s[5].estado, 'coletando_dados');
  assert.equal(s[5].efeitos.atualizarPedido.status, 'coletando_dados');
  assert.equal(s[5].efeitos.atualizarPedido.comprovante_url, 'wa:ABC');
  assert.match(textos(s[5]), /Nome completo[\s\S]*CPF[\s\S]*E-mail da sua conta na Ticketmaker/);
  assert.doesNotMatch(textos(s[5]), /Telefone/, 'no WhatsApp o telefone é o próprio número');
  const adm = s[5].acoes[0].mensagens[0];
  assert.equal(adm.tipo, 'imagem');
  assert.match(adm.texto, /pedido #42/);
  // tudo numa mensagem -> validação
  assert.equal(s[6].estado, 'aguardando_validacao');
  assert.deepEqual(s[6].efeitos.atualizarPedido, { id: 42, nome: 'Ana Maria Souza', cpf: '529.982.247-25', email: 'ana@exemplo.com', telefone: '5571999990000', status: 'aguardando_validacao' });
  assert.ok(!JSON.stringify(s[6].contexto).includes('529.982.247-25'), 'CPF inteiro não fica no contexto');
  const validar = s[6].acoes[0].mensagens[0].texto;
  assert.match(validar, /\/aprovar 42/);
  assert.match(validar, /\*\*\*\.982\.247-\*\*/);
  assert.match(validar, /Ticketeira: Ticketmaker/);
  assert.match(textos(s[7]), /ainda tá em validação/);
  // Número do pedido só para o admin.
  assert.doesNotMatch(textos(s[6]) + textos(s[7]), /#42/);
  assert.match(s[4].mensagens[2].texto, /me manda o comprovante/);
});

test('dados aos poucos: cobra só o que falta; Instagram pede telefone', () => {
  const ig = (texto) => ({ canal: 'instagram', ...(typeof texto === 'string' ? { texto } : texto) });
  const s = conversa(['1', '1', '2', 'pix', { midia: { tipo: 'imagem', url: 'https://cdn/x.jpg' } }, 'Ana Maria Souza', 'já paguei', '529.982.247-24', '529.982.247-25 ana@ex.com', '(71) 99999-8888'].map(ig));
  assert.match(textos(s[4]), /Telefone com DDD/);
  assert.match(textos(s[5]), /Só falta: CPF, e-mail da sua conta na Ticketmaker e telefone com DDD/);
  assert.equal(s[6].estado, 'coletando_dados', '"já paguei" não vira nome nem avança');
  assert.match(textos(s[7]), /CPF não parece válido/);
  assert.match(textos(s[8]), /Só falta: telefone com DDD/);
  assert.equal(s[9].estado, 'aguardando_validacao');
  assert.equal(s[9].efeitos.atualizarPedido.telefone, '71999998888');
});

test('Pix no Instagram (API oficial): o robô pede o comprovante, igual ao WhatsApp', () => {
  const s = conversa(['oi', '1', '1', '2', 'pix'].map((texto) => ({ canal: 'instagram', texto })));
  assert.equal(s[4].estado, 'aguardando_comprovante');
  assert.equal(s[4].mensagens.length, 3);
  assert.equal(s[4].mensagens[2].texto, 'Tá no nome de BF Tickets (Nubank).\nAssim que pagar, me manda o comprovante por aqui (foto ou print) 😉');
});

test('fluxo link termina e volta ao início', () => {
  const s = conversa(['quero 3 ingressos pro pagode', 'link']);
  assert.equal(s[0].estado, 'escolhendo_pagamento');
  assert.match(textos(s[0]), /3x Pagode do Rio Vermelho = R\$ 180,00/);
  assert.equal(s[1].estado, 'inicio');
  assert.equal(s[1].mensagens[1].texto, 'https://bf.example/pagode');
  assert.deepEqual(s[1].contexto, {});
  assert.equal(s[1].mensagens.length, 3); // sem link do Pix sem taxa: só cartão
});

test('festa com dois links manda cartão e Pix sem taxa', () => {
  const eventos = [{ ...EVENTOS[1], link_pix_sem_taxa: 'https://bf.example/pagode-pix' }, EVENTOS[0]];
  const s = conversa(['quero 2 ingressos pro pagode', 'cartao'], { eventos });
  assert.equal(s[1].estado, 'inicio');
  const m = s[1].mensagens;
  assert.equal(m[1].texto, 'https://bf.example/pagode');
  assert.match(m[2].texto, /Pix, sem taxa/);
  assert.equal(m[3].texto, 'https://bf.example/pagode-pix');
  assert.equal(m[3].fixa, 'link Pix sem taxa');
  assert.match(m[4].texto, /Qualquer dúvida/);
});

test('cartão parcelado: 3ª opção só para o número em teste, pedido de cartão e espera do link', () => {
  const config = { ...CONFIG, parcelado_auto: 'true', infinitepay_handle: '$bf-teste', infinitepay_chave_ok: 'true', parcelado_contatos: '5571999990000' };
  const s = conversa(['quero 2 ingressos pro pagode', '3'], { config });
  assert.match(textos(s[0]), /3 - Parcelado em até 12x/);
  assert.equal(s[1].estado, 'aguardando_cartao');
  assert.deepEqual(s[1].efeitos.novoPedido, { evento_id: 2, quantidade: 2, valor_total: 120, forma: 'cartao', status: 'aguardando_comprovante' });
  assert.match(textos(s[1]), /gerando seu link de pagamento de R\$ 120,00/);
  // outro número: pergunta antiga, sem a 3ª opção
  const outro = conversa(['quero 2 ingressos pro pagode'], { config: { ...config, parcelado_contatos: '5571888887777' } });
  assert.doesNotMatch(textos(outro[0]), /Parcelado/);
  // "parcelado" escrito também vale; enquanto espera, lembra do link
  const s2 = conversa(['quero 2 ingressos pro pagode', 'quero parcelar em 10x', 'e ai?'], { config });
  assert.equal(s2[1].estado, 'aguardando_cartao');
  assert.match(textos(s2[2]), /link de pagamento tá aqui em cima/);
});

test('evento único pula escolhendo_evento', () => {
  const s = conversa(['quero comprar ingresso'], { eventos: [EVENTOS[0]] });
  assert.equal(s[0].estado, 'escolhendo_qtd');
});

test('quantidade inválida e CPF/e-mail inválidos não avançam', () => {
  const s = conversa(['1', '1', '50', 'dois', 'pix', { midia: { tipo: 'documento', mimetype: 'application/pdf', ref: 'wa:X' } }, 'Ana', 'Ana Souza', '111.111.111-11', '123.456.789-00', '52998224725', 'ana@', 'ana@ex.com']);
  assert.equal(s[2].estado, 'escolhendo_qtd');
  assert.match(textos(s[2]), /de 1 a 10/);
  assert.equal(s[3].estado, 'escolhendo_pagamento');
  assert.match(textos(s[6]), /Só falta: nome completo, CPF/, 'nome sem sobrenome');
  assert.match(textos(s[7]), /Só falta: CPF e e-mail/);
  assert.match(textos(s[8]), /CPF não parece válido/, 'CPF repetido');
  assert.match(textos(s[9]), /CPF não parece válido/, 'dígito errado');
  assert.match(textos(s[10]), /Só falta: e-mail/);
  assert.equal(s[11].estado, 'coletando_dados', 'e-mail incompleto');
  assert.equal(s[12].estado, 'aguardando_validacao');
});

test('texto sem comprovante só lembra; áudio não suportado', () => {
  const s = conversa(['1', '1', '1', 'pix', 'já paguei', { midia: { tipo: 'audio' } }]);
  assert.equal(s[4].estado, 'aguardando_comprovante');
  assert.match(textos(s[4]), /aguardando o comprovante/);
  assert.equal(s[5].estado, 'aguardando_comprovante');
  assert.match(textos(s[5]), /só consigo ler texto/);
});

test('intenções globais: cancelar cancela o pedido aberto', () => {
  const s = conversa(['1', '1', '1', 'pix', 'cancelar']);
  assert.equal(s[4].estado, 'inicio');
  assert.deepEqual(s[4].efeitos.atualizarPedido, { id: 42, status: 'cancelado' });
});

test('intenções globais: atendente pausa e avisa admin', () => {
  const s = conversa(['1', 'quero falar com atendente', 'oi?']);
  assert.equal(s[1].estado, 'humano');
  assert.equal(s[1].pausado_ate, '2026-11-13T00:00:00.000Z');
  assert.match(s[1].acoes[0].mensagens[0].texto, /pediu atendente/);
  assert.equal(s[2].mensagens.length, 0, 'pausado não responde');
});

test('intenções globais: listar eventos no meio do fluxo repergunta', () => {
  const s = conversa(['1', '1', 'eventos']);
  assert.equal(s[2].estado, 'escolhendo_qtd');
  assert.match(textos(s[2]), /eventos com ingresso/);
  assert.match(textos(s[2]), /Quantos ingressos/);
});

test('dúvida responde só com dados do banco; sem eventos passa para humano', () => {
  const s = conversa(['onde vai ser o festival verão?']);
  assert.match(textos(s[0]), /Arena Fonte Nova/);
  assert.match(textos(s[0]), /https:\/\/bf\.example\/verao/);
  const v = conversa(['qual o preço?'], { eventos: [] });
  assert.equal(v[0].estado, 'humano');
  assert.match(textos(v[0]), /não tem evento à venda/);
});

test('quero vender: coleta e registra oferta', () => {
  const s = conversa(['quero vender meu ingresso do pagode', '2', 'pista', 'R$ 80,00']);
  assert.equal(s[0].estado, 'venda_coletando');
  assert.match(textos(s[0]), /Quantos/);
  assert.equal(s[3].estado, 'inicio');
  assert.deepEqual(s[3].efeitos.novaOferta, { evento_texto: 'Pagode do Rio Vermelho', quantidade: 2, setor: 'pista', valor_pedido: 80 });
  assert.match(s[3].acoes[0].mensagens[0].texto, /Oferta de venda/);
});

test('texto ambíguo pede LLM; baixa confiança 2x passa para humano', () => {
  const ctx = { canal: 'instagram', contato_id: '99', texto: 'blz e aquele role la', agora: AGORA, eventos: EVENTOS, config: CONFIG, textos: {}, prompt: 'P', modelo: 'm' };
  const r = processar(ctx);
  assert.equal(r.precisaLLM, true);
  assert.equal(r.llm.reasoning_effort, 'none');
  assert.equal(r.llm.response_format.json_schema.strict, true);
  assert.ok(!('temperature' in r.llm) && !('max_tokens' in r.llm));
  assert.deepEqual(r.llm.messages[0], { role: 'developer', content: 'P' });
  assert.equal(r.llm.model, 'm');
  const baixa = () => respostaLLM({ intencao: 'outro', confianca: 0.2 });
  const s = conversa(['hmm aquele role', 'sei la mano'], { llm: baixa });
  assert.equal(s[0].estado, 'inicio');
  assert.match(textos(s[0]), /não peguei/);
  assert.equal(s[1].estado, 'humano');
});

test('LLM extrai evento e quantidade; valores fora do contrato são ignorados', () => {
  const s = conversa(['bora naquele role da fonte nova eu e minha mina'], { llm: () => respostaLLM({ intencao: 'comprar', evento_id: 1, quantidade: 2, confianca: 0.9 }) });
  assert.equal(s[0].estado, 'escolhendo_pagamento');
  const lixo = conversa(['xpto blah'], { llm: () => respostaLLM({ intencao: 'hackear', evento_id: 999, confianca: 5 }) });
  assert.equal(lixo[0].estado, 'inicio');
  const falhou = conversa(['xpto blah'], { llm: () => ({}) });
  assert.match(textos(falhou[0]), /não peguei/);
});

test('bot desligado, pausa vigente e contexto expirado', () => {
  const base = { canal: 'whatsapp', contato_id: '1', texto: '2', agora: AGORA, eventos: EVENTOS, textos: {} };
  assert.equal(processar({ ...base, config: { ...CONFIG, bot_ligado: 'false' } }).mensagens.length, 0);
  const pausado = processar({ ...base, config: CONFIG, conversa: { estado: 'humano', contexto: {}, pausado_ate: '2026-11-12T13:00:00Z' } });
  assert.equal(pausado.mensagens.length, 0);
  assert.equal(pausado.estado, 'humano');
  const voltou = processar({ ...base, texto: 'oi', config: CONFIG, conversa: { estado: 'humano', contexto: {}, pausado_ate: '2026-11-12T11:00:00Z' } });
  assert.equal(voltou.estado, 'inicio');
  assert.equal(voltou.pausado_ate, null);
  const velho = processar({ ...base, config: CONFIG, conversa: { estado: 'escolhendo_qtd', contexto: { evento_id: 1 }, atualizado_em: '2026-11-10T00:00:00Z' } });
  assert.equal(velho.estado, 'venda_coletando', '"2" no início = vender');
});

test('mídia fora de hora vai para humano', () => {
  const s = conversa([{ midia: { tipo: 'imagem', url: 'https://x/y.jpg' } }]);
  assert.equal(s[0].estado, 'humano');
  assert.equal(s[0].acoes[0].mensagens[0].url, 'https://x/y.jpg');
});

test('lerValor', () => {
  assert.equal(lerValor('R$ 1.250,50'), 1250.5);
  assert.equal(lerValor('200 reais'), 200);
  assert.equal(lerValor('1,250.00'), 1250);
  assert.equal(lerValor('sei lá'), null);
});

test('sqlGravar: escapa texto, mascara CPF no histórico e liga pedido novo ao contexto', () => {
  const ctx = { canal: 'whatsapp', contato_id: "55'71", nome: "D'Ávila", texto: 'meu cpf 529.982.247-25' };
  const sql = sqlGravar(ctx, { estado: 'aguardando_comprovante', contexto: { a: 1 }, mensagens: [{ tipo: 'texto', texto: 'ok' }], efeitos: { novoPedido: { evento_id: 1, quantidade: 2, valor_total: 300, forma: 'pix', status: 'aguardando_comprovante' } } });
  assert.match(sql, /'55''71'/);
  assert.match(sql, /'D''Ávila'/);
  assert.match(sql, /\*\*\*\.982\.247-\*\*/);
  assert.ok(!sql.includes('529.982.247-25'));
  assert.match(sql, /jsonb_build_object\('pedido_id', \(select id from np\)\)/);
});

test('lit: $ nunca chega cru na query (pg-promise do n8n)', () => {
  assert.equal(lit('R$1 \\ ok'), "U&'R\\00241 \\\\ ok'");
  assert.equal(lit({ a: '$' }), "U&'{\"a\":\"\\0024\"}'::jsonb");
  assert.equal(lit("it's"), "'it''s'");
});

// ── setores, lotes e promoções ──
const SHOW = {
  id: 3, nome: 'Show Lounge', data_evento: '2026-12-20T22:00:00-03:00', link_compra: 'https://bf.example/show', preco: '0', ticketeira: 'Ingresse',
  setores: ['Pista', 'VIP'],
  lotes: [
    { nome: '1º lote', precos: [50, 100], ate: '2026-11-10T23:59:59-03:00' }, // venceu antes de AGORA
    { nome: '2º lote', precos: [60, ''], sem_taxa: true }, // VIP fora deste lote
    { nome: '3º lote', precos: [80, 150] },
  ],
  promos: [{ texto: 'Leve 3 e ganhe 10%', desconto: 10, min_qtd: 3 }, { texto: 'Vencida', desconto: 50, ate: '2026-11-01T00:00:00-03:00' }],
};

test('lote vigente pula o vencido e cobra o setor do lote atual com desconto', () => {
  const s = conversa(['quero comprar', '3', 'pix'], { eventos: [SHOW] });
  // só a Pista está no 2º lote: escolhe sozinho e pede a quantidade com o preço do lote
  assert.equal(s[0].estado, 'escolhendo_qtd');
  assert.match(textos(s[0]), /Show Lounge \(Pista\) tá R\$ 60,00 \(2º lote, sem taxa\)/);
  assert.match(textos(s[0]), /🔥 Leve 3 e ganhe 10%/);
  assert.doesNotMatch(textos(s[0]), /Vencida/);
  assert.match(textos(s[1]), /3x Show Lounge \(Pista\) = R\$ 162,00 \(10% off no Pix\)/);
  assert.equal(s[2].efeitos.novoPedido.valor_total, 162);
  assert.equal(s[2].efeitos.novoPedido.setor, 'Pista');
  assert.equal(s[2].efeitos.novoPedido.lote, '2º lote, sem taxa');
});

test('evento com vários setores pergunta o setor', () => {
  const ev = { ...SHOW, lotes: [SHOW.lotes[2]] };
  const s = conversa(['quero comprar', 'vip', '2'], { eventos: [ev] });
  assert.equal(s[0].estado, 'escolhendo_setor');
  assert.match(textos(s[0]), /1 - Pista — R\$ 80,00\n2 - VIP — R\$ 150,00/);
  assert.equal(s[1].estado, 'escolhendo_qtd');
  assert.match(textos(s[2]), /2x Show Lounge \(VIP\) = R\$ 300,00/);
});

test('todos os lotes esgotados passa para humano', () => {
  const ev = { ...SHOW, lotes: SHOW.lotes.map((l) => ({ ...l, esgotado: true })) };
  const [r] = conversa(['quero comprar'], { eventos: [ev] });
  assert.equal(r.estado, 'humano');
  assert.match(textos(r), /esgotaram/);
});

test('escolha falada ("o primeiro", "a segunda opção", "o último") vale para evento e setor', () => {
  assert.match(textos(conversa(['quero ingresso', 'o primeiro'])[1]), /Festival Verão Bahia tá R\$ 150,00/);
  assert.match(textos(conversa(['quero ingresso', 'pode ser o último!'])[1]), /Pagode do Rio Vermelho tá R\$ 60,00/);
  const comSetor = [{ ...EVENTOS[0], setores: ['Pista', 'VIP'], lotes: [{ nome: '1º lote', precos: [50, 90] }] }];
  assert.match(textos(conversa(['quero ingresso', 'a segunda opção'], { eventos: comSetor })[1]), /\(VIP\) tá R\$ 90,00/);
  // Só a mensagem inteira, sem confundir com dia da semana nem passar do fim da lista.
  for (const t of ['na sexta', 'segunda', 'primeiro quero saber o preço', 'a quarta']) assert.equal(opcaoFalada(t, 3), null, t);
});

test('número ou ordinal logo depois da lista de eventos escolhe o evento (não vira venda)', () => {
  for (const resposta of ['2', 'o segundo']) {
    const s = conversa(['quais eventos vocês têm?', resposta]);
    assert.equal(s[1].estado, 'escolhendo_qtd', resposta);
    assert.match(textos(s[1]), /Pagode do Rio Vermelho/);
  }
  assert.equal(conversa(['quais eventos vocês têm?', 'valeu', '2'])[2].estado, 'venda_coletando', 'a lista só vale para a resposta seguinte');
});

test('link do grupo: pedido manda o link, resposta de story manda uma vez, sem link configurado não manda', () => {
  const LINK = 'https://chat.whatsapp.com/TESTE123';
  const cfg = { ...CONFIG, grupo_link: LINK };
  const um = (entrada, conv = null, config = cfg) => {
    const ctx = { canal: 'instagram', contato_id: '1', nome: 'Ana', agora: AGORA, eventos: EVENTOS, config, textos: {}, conversa: conv, ...entrada };
    const r = processar(ctx);
    return r.precisaLLM ? processar(ctx, respostaLLM({ intencao: 'saudacao', evento_id: null, quantidade: null, nome: null, cpf: null, email: null, confianca: 0.9 })) : r;
  };
  for (const t of ['me manda o link do grupo', 'quero entrar no grupo', 'tem grupo?', 'qual o grupo do zap?']) {
    const r = um({ texto: t });
    assert.ok(textos(r).includes(LINK), t);
  }
  // no meio do pedido: manda o link e repergunta
  const s = conversa(['1', 'link do grupo']);
  assert.ok(!textos(s[1]).includes(LINK)); // sem grupo_link no CONFIG padrão: não manda link
  const r2 = um({ texto: 'link do grupo' }, { estado: 'escolhendo_evento', contexto: {}, atualizado_em: AGORA });
  assert.ok(textos(r2).includes(LINK));
  assert.equal(r2.estado, 'escolhendo_evento');
  // resposta de story: boas-vindas + link; a segunda resposta não repete o link
  const st = { midia: { tipo: 'resposta_story', url: null } };
  const a = um({ texto: '🔥🔥', ...st });
  assert.ok(textos(a).includes(LINK));
  assert.equal(a.acoes.length, 0); // não vai pro admin como anexo
  const b = um({ texto: 'que massa', ...st }, { estado: a.estado, contexto: a.contexto, atualizado_em: AGORA });
  assert.ok(!textos(b).includes(LINK));
  // sem link no config: story é atendido normal, sem link
  const c = um({ texto: 'oi', ...st }, null, CONFIG);
  assert.ok(c.mensagens.length > 0);
  assert.ok(!/chat\.whatsapp/.test(textos(c)));
});

test('opinião sobre a festa: indica o Vale o Rolê; pechincha não conta como opinião', () => {
  for (const t of ['o que vc acha do oboé?', 'Oq você acha dessa festa', 'vale a pena?', 'você recomenda?', 'a festa é boa?']) assert.equal(intencaoGlobalTeste(t), 'opiniao_festa', t);
  for (const t of ['o que acha de fazer por 700?', 'vale a pena pagar no pix?', 'acho que quero 2', 'quero ingresso']) assert.notEqual(intencaoGlobalTeste(t), 'opiniao_festa', t);
  const eventos = [{ id: 1, nome: 'Festa A', ativo: true, preco: 100, data_evento: '2030-01-01T20:00:00Z', link_compra: 'https://x.com' }];
  const base = { canal: 'whatsapp', contato_id: '557188887777', nome: 'Ana', eventos, textos: {}, config: {}, historico: [], agora: '2029-01-01T12:00:00Z' };
  const r = processarTeste({ ...base, texto: 'o que vc acha da festa a?', conversa: { estado: 'escolhendo_qtd', contexto: { evento_id: 1, setor_i: 0 } } });
  const falas = r.mensagens.map((m) => m.texto).join('\n');
  assert.match(falas, /https:\/\/valeorole\.com\.br/);
  assert.match(falas, /Quantos ingressos/);
  assert.equal(r.estado, 'escolhendo_qtd');
});

const EV_VENDA = [{ id: 1, nome: 'Festa A', ativo: true, preco: 90, ticketeira: 'Ingresse', setores: ['Pista', 'VIP'], lotes: [{ nome: '', precos: [90, 180] }], data_evento: '2030-01-01T20:00:00Z', link_compra: 'https://x.com' }];
const conversaVenda = (texto, estado, contexto, estilo = 'todos') => {
  const r = processarTeste({ canal: 'whatsapp', contato_id: '557188887777', nome: 'Ana', eventos: EV_VENDA, textos: {}, config: { estilo_amiga: estilo, parcelado_auto: 'true', infinitepay_handle: 'x', infinitepay_repasse_conta: 'true' }, historico: [], agora: '2029-01-01T12:00:00Z', texto, conversa: { estado, contexto } });
  return { ...r, falas: (r.mensagens ?? []).map((m) => m.texto).join('\n') };
};
const VIP = { evento_id: 1, setor_i: 1, setor: 'VIP' };

test('vendedora: caro oferece setor mais barato e parcelado, e volta para a pergunta', () => {
  const r = conversaVenda('ta muito caro', 'escolhendo_qtd', VIP);
  assert.match(r.falas, /Pista por R\$ 90,00/);
  assert.match(r.falas, /12x/);
  assert.match(r.falas, /Quantos ingressos/);
  assert.equal(r.acoes.length, 0);
});

test('vendedora: pechincha avisa o admin uma vez e não vira quantidade nem desconto', () => {
  const r = conversaVenda('faz 3 ingressos por 400?', 'escolhendo_qtd', VIP);
  assert.equal(r.estado, 'escolhendo_qtd');
  assert.equal(r.acoes[0].mensagens.length, 1);
  assert.doesNotMatch(r.falas, /400/);
  assert.equal(conversaVenda('consegue um desconto?', 'escolhendo_qtd', r.contexto).acoes.length, 0);
});

test('vendedora: "vou pensar" pergunta o motivo; "o valor" cai na resposta de preço', () => {
  const r = conversaVenda('vou pensar e te falo', 'escolhendo_qtd', VIP);
  assert.match(r.falas, /pesando mais/);
  assert.match(conversaVenda('o valor', 'escolhendo_qtd', r.contexto).falas, /Te entendo/);
  assert.doesNotMatch(conversaVenda('te aviso quando pagar', 'aguardando_comprovante', { ...VIP, pedido_id: 9 }).falas, /pesando mais/);
});

test('vendedora: dúvida no começo termina oferecendo, e "quero" já entra na compra', () => {
  const r = conversaVenda('que horas começa a festa a?', 'inicio', {});
  assert.match(r.falas, /Quer garantir o seu pro Festa A\?/);
  assert.equal(conversaVenda('quero', 'inicio', r.contexto).estado, 'escolhendo_setor');
});

test('vendedora desligada: nada muda para os outros clientes', () => {
  assert.doesNotMatch(conversaVenda('que horas começa a festa a?', 'inicio', {}, '').falas, /garantir o seu/);
  assert.equal(conversaVenda('ta muito caro', 'escolhendo_qtd', VIP, '').precisaLLM, true);
});
