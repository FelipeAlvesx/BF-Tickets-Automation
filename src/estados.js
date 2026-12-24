// Máquina de estados do atendimento (canal-agnóstica, determinística).
// processar(ctx) -> {precisaLLM, llm} quando o texto livre é ambíguo;
// processar(ctx, respostaLLM) -> {mensagens, acoes, estado, contexto, pausado_ate, efeitos}.
// respostaLLM = objeto cru da API (ou {} se a chamada falhou).

import { textoBot, falasBot, nomeFalado, varsEvento, listaEventos, formatarPreco, ticketeira, setoresAVenda, loteAtual, nomeLote, promosAtivas, descontoPara, totalPedido } from './templates.js';
import { atalhos, intencaoGlobal, objecao, INTENCOES_VENDA, opcaoMenu, opcaoFalada, extrairQuantidade, acharEvento, normalizar, pedidoLLM, lerRespostaLLM } from './extrator.js';
import { ATENDENTE_PADRAO, estiloAmiga } from './redacao.js';
import { validarEmail, formatarCpf, mascararCpf, extrairDados } from './cpf.js';
import { pixAutoAtivo, valorUnico } from './pix.js';
import { parceladoAtivo } from './cartao.js';
import { diaPedido, temOpcaoPorDia, opcoesDoDia, menuDeOpcoes, opcoesPorTexto, maisEmConta, dataDaOpcao, opcoesFaladas, opcaoFaladaNome, eventosFalados } from './dias.js';

export const MAX_QTD = 10;
const CONFIANCA_MIN = 0.6;
const EXPIRA_MS = 24 * 3600 * 1000;
const PRECISA_LLM = Symbol('precisa_llm');
const ESTADOS_COM_PEDIDO = ['aguardando_comprovante', 'aguardando_cartao', 'coletando_dados'];
const ESTADOS_ANTIGOS = ['coletando_nome', 'coletando_cpf', 'coletando_email']; // viraram coletando_dados

export function processar(ctx, respostaLLM) {
  try {
    return executar(ctx, respostaLLM);
  } catch (e) {
    if (e !== PRECISA_LLM) throw e;
    const conv = ctx.conversa ?? {};
    return { precisaLLM: true, llm: pedidoLLM({ prompt: ctx.prompt ?? '', modelo: ctx.modelo, texto: ctx.texto, estado: conv.estado ?? 'inicio', eventos: ctx.eventos ?? [] }) };
  }
}

function executar(ctx, respostaLLM) {
  const agora = new Date(ctx.agora ?? Date.now());
  const cfg = ctx.config ?? {};
  const eventos = ctx.eventos ?? [];
  const textos = ctx.textos ?? {};
  const conv = ctx.conversa ?? {};
  const t = String(ctx.texto ?? '').trim();
  // Resposta a um story do Instagram: não é anexo; a primeira vez na conversa ganha o link do grupo.
  const respostaStory = ctx.midia?.tipo === 'resposta_story';
  const midia = respostaStory ? null : ctx.midia ?? null;

  let estado = conv.estado || 'inicio';
  if (ESTADOS_ANTIGOS.includes(estado)) estado = 'coletando_dados';
  let c = { ...(conv.contexto ?? {}) };
  let pausado_ate = conv.pausado_ate ?? null;
  const mensagens = [];
  const admin = [];
  const efeitos = {};
  const atendente = String(cfg.atendente_nome ?? '').trim() || ATENDENTE_PADRAO;
  const vendedora = estiloAmiga(cfg, ctx.contato_id);
  const msg = (chave, vars = {}) => { for (const texto of falasBot(textos, chave, vendedora, { atendente, ...vars })) mensagens.push({ tipo: 'texto', texto }); };
  const festas = (es = eventos) => (vendedora ? eventosFalados(es, agora) : listaEventos(es));
  // Mensagem que sai exatamente assim, mesmo com a conversa humanizada (fixa = rótulo para a IA).
  const fixa = (texto, rotulo) => mensagens.push({ tipo: 'texto', texto, fixa: rotulo });
  const linkGrupo = String(cfg.grupo_link ?? '').trim();
  const mandarGrupo = () => {
    if (!linkGrupo) return false;
    msg('link_grupo', { link_grupo: linkGrupo });
    c.grupo_em = agora.toISOString();
    return true;
  };
  const fimStory = () => { if (respostaStory && mensagens.length && !c.grupo_em) mandarGrupo(); };
  const fim = () => (fimStory(), { mensagens, acoes: admin.length ? [{ tipo: 'avisar_admin', mensagens: admin }] : [], estado, contexto: c, pausado_ate, efeitos });

  // Bot desligado ou chat pausado: só registra.
  if (String(cfg.bot_ligado) === 'false') return fim();
  if (pausado_ate && new Date(pausado_ate) > agora) return fim();
  pausado_ate = null;
  if (estado === 'humano' || (conv.atualizado_em && agora - new Date(conv.atualizado_em) > EXPIRA_MS)) {
    estado = 'inicio';
    c = {};
  }

  const evento = (id) => eventos.find((e) => Number(e.id) === Number(id)) ?? null;
  const unico = () => (eventos.length === 1 ? eventos[0] : null);
  const contato = ctx.contato_id;
  const primeiroNome = (ctx.nome ?? '').trim().split(/\s+/)[0];
  const vPedido = () => {
    const e = evento(c.evento_id);
    const nome = (e?.nome ?? c.evento_nome ?? '') + (c.setor ? ` (${c.setor})` : '');
    const total = formatarPreco(c.total) + (c.desconto ? ` (${c.desconto}% off no Pix)` : '');
    return { pedido_id: c.pedido_id, evento: nome, quantidade: c.quantidade, total, ticketeira: ticketeira(e) };
  };
  const querTelefone = ctx.canal === 'instagram'; // no WhatsApp o telefone é o próprio número
  const lembrarPix = () => (c.pix_auto ? msg('lembrar_pix_auto', { total_pix: formatarPreco(c.total) }) : msg('lembrar_comprovante'));
  // Com o cartão parcelado (InfinitePay) ligado, a pergunta do pagamento ganha a 3ª opção.
  const parcelado = () => parceladoAtivo(cfg, c.evento_id, contato);
  const pedirPagamento = () => {
    // Um ingresso só, preço que acabou de ser dito: repetir o total é coisa de máquina.
    const jaDisse = c.disse_preco === c.total && c.quantidade === 1;
    delete c.disse_preco;
    const v = vPedido();
    msg(parcelado() ? 'escolher_pagamento_parcelado' : 'escolher_pagamento', { ...v, fica: jaDisse ? '' : c.quantidade > 1 ? `Os ${c.quantidade} dão ${v.total}` : `Fica ${v.total}` });
  };

  // ── ações reutilizáveis ──
  const humano = () => {
    estado = 'humano';
    const horas = Number(cfg.pausa_humano_horas) || 12;
    pausado_ate = new Date(agora.getTime() + horas * 3600 * 1000).toISOString();
    c.falhas = 0;
    msg('chamando_humano');
    admin.push({ tipo: 'texto', texto: textoBot(textos, 'admin_humano', { canal: ctx.canal, contato, nome: ctx.nome ?? '' }) });
  };
  const boasVindas = () => {
    if (vendedora) c.perguntou_festa = true;
    msg(vendedora && ctx.historico?.length ? 'boas_vindas_volta' : 'boas_vindas', { nome_cliente: primeiroNome ? `, ${primeiroNome}` : '' });
  };
  const cancelar = () => {
    if (c.pedido_id && ESTADOS_COM_PEDIDO.includes(estado)) efeitos.atualizarPedido = { id: c.pedido_id, status: 'cancelado' };
    estado = 'inicio';
    c = {};
    msg('cancelado');
  };
  const listar = () => {
    if (!eventos.length) return humanoSemEventos();
    msg('lista_eventos', { lista_eventos: festas() });
    if (estado === 'inicio') c[vendedora ? 'perguntou_festa' : 'listou'] = true; // a próxima resposta pode escolher um da lista
  };
  // Não sabe responder: passa para humano, com o texto de "sem eventos" no lugar de "chamando_humano".
  const humanoSemEventos = () => {
    humano();
    mensagens[mensagens.length - 1] = { tipo: 'texto', texto: textoBot(textos, 'sem_eventos') };
  };
  const duvida = (id) => {
    const e = evento(id) ?? evento(c.evento_id) ?? unico();
    if (e && vendedora) return informar(e);
    if (e) return msg('info_evento', varsEvento(e, agora));
    if (eventos.length) return listar();
    humanoSemEventos();
  };
  // Responde o que ele perguntou, em vez de despejar a ficha inteira da festa.
  const informar = (e) => {
    const n = normalizar(t);
    const v = varsEvento(e, agora);
    const precos = setoresAVenda(e, agora).map((x) => x.preco);
    if (!precos.length) return msg('esgotado', { evento: nomeFalado(e.nome) });
    const SEMANA = { dom: 'domingo', seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sáb: 'sábado' };
    const vars = { nome: nomeFalado(e.nome), data: v.data.replace(/^(\p{L}{3}),/u, (x, d) => `${SEMANA[d] ?? d},`), local: v.local, atracoes: v.atracoes, promo: v.promo, preco_min: formatarPreco(Math.min(...precos)),
      no_local: v.local ? `, em ${v.local}` : '', com_atracoes: v.atracoes ? `Vai ter ${v.atracoes}` : '' };
    const quer = [
      v.data && /\b(quando|que dia|qual dia|horas?|horario|data)\b/.test(n) && 'info_data',
      v.local && /\b(onde|local|lugar|endereco)\b/.test(n) && 'info_local',
      v.atracoes && /\b(atrac\w*|quem|canta|toca|line ?up|banda)\b/.test(n) && 'info_atracoes',
      /\b(quanto|preco|valor|custa)\b/.test(n) && 'info_preco',
    ].filter(Boolean);
    for (const k of quer.length ? quer : ['info_evento']) for (const texto of falasBot(textos, k, true, vars)) mensagens.push({ tipo: 'texto', texto });
  };
  const reperguntar = () => {
    const e = evento(c.evento_id);
    delete c.menu_ev;
    if (estado === 'escolhendo_evento') msg('escolher_evento', { lista_eventos: festas() });
    else if (estado === 'escolhendo_setor') pedirSetor(e);
    else if (estado === 'escolhendo_qtd') pedirQtd(e);
    else if (estado === 'escolhendo_pagamento') pedirPagamento();
    else if (estado === 'aguardando_comprovante') lembrarPix();
    else if (estado === 'aguardando_cartao') msg('lembrar_cartao');
    else if (estado === 'inicio') boasVindas();
  };
  const falha = () => {
    c.falhas = (c.falhas ?? 0) + 1;
    if (c.falhas >= 2) return humano();
    msg('nao_entendi');
    reperguntar();
  };
  const extrair = () => {
    const a = atalhos(t, eventos);
    if (a) return a;
    if (respostaLLM === undefined) throw PRECISA_LLM;
    return lerRespostaLLM(respostaLLM, eventos);
  };
  // Intenções que valem nos estados de texto livre. true = tratou.
  // Pergunta se é robô: resposta honesta e fixa (a IA não reescreve), oferecendo uma pessoa.
  const souAssistente = () => {
    fixa(textoBot(textos, 'sou_assistente', { atendente }), 'aviso de que é a assistente virtual');
    if (estado !== 'inicio') reperguntar();
  };
  // Opinião sobre a festa: a Ana não inventa, indica o site com as notas de quem foi (pedido do Guilherme).
  const opinar = (e) => {
    msg('opiniao_festa');
    fechar(e);
  };
  // ── Ana vendedora (liga junto com o estilo amiga): responde a objeção com argumento verdadeiro e volta a
  // puxar a venda. Nunca inventa urgência nem comparação, e nunca dá desconto: pechincha vira aviso ao admin.
  // Volta para a pergunta que falta sem repetir preço e resumo (repetir o valor logo depois do "tá caro" esfria).
  const retomar = () => {
    if (estado === 'escolhendo_setor') return msg('retomar_setor');
    if (estado === 'escolhendo_qtd') return msg('retomar_qtd');
    if (estado === 'escolhendo_pagamento') return msg(parcelado() ? 'retomar_pagamento_parcelado' : 'retomar_pagamento');
    reperguntar();
  };
  const fechar = (e) => {
    if (estado !== 'inicio') return vendedora ? retomar() : reperguntar();
    if (!vendedora || !e) return;
    c.evento_id = e.id;
    c.ofereceu = true;
    msg('puxar_compra', { evento: nomeFalado(e.nome) });
  };
  const opcoesDeVenda = (e) => {
    const linhas = [];
    const s = e ? setoresAVenda(e, agora) : [];
    const atual = s.find((x) => x.i === c.setor_i);
    const barato = atual && maisEmConta(s, atual);
    if (barato) linhas.push(`${barato.outroDia ? 'Se outro dia servir, tem' : 'Tem opção mais em conta:'} ${barato.nome} por ${formatarPreco(barato.preco)}.`);
    if (e) for (const p of promosAtivas(e, agora)) linhas.push(`Tem promoção: ${p.texto.trim()}.`);
    if (e && parceladoAtivo(cfg, e.id, contato)) linhas.push('Dá pra parcelar em até 12x no cartão (os juros do parcelamento ficam por sua conta).');
    return linhas.map((l) => '\n' + l).join('');
  };
  const avisarQuente = (motivo, e) => {
    if ((c.avisos_venda ??= []).includes(motivo)) return;
    c.avisos_venda.push(motivo);
    admin.push({ tipo: 'texto', texto: textoBot(textos, `admin_${motivo}`, { canal: ctx.canal, contato, nome: ctx.nome ?? '', evento: e?.nome?.trim() ?? 'sem festa escolhida', fala: t.slice(0, 200) }) });
  };
  const vender = (x) => {
    const e = evento(x.evento_id) ?? evento(c.evento_id) ?? unico();
    const vars = { opcoes: opcoesDeVenda(e), ticketeira: ticketeira(e) };
    c.falhas = 0;
    if (x.intencao === 'vai_pensar') {
      msg('vendas_pensar');
      c.perguntou_motivo = true;
      if (e && !c.retomado_em) { c.evento_id ??= e.id; c.pensou_em = agora.toISOString(); } // volta amanhã (src/retomar.js)
      return avisarQuente('vai_pensar', e);
    }
    if (x.intencao === 'desconfianca') msg('vendas_confianca', vars);
    if (x.intencao === 'objecao_preco') msg('vendas_caro', vars);
    if (x.intencao === 'pechincha') { msg('vendas_pechincha', vars); avisarQuente('pechincha', e); }
    fechar(e);
  };
  // Sem a vendedora ligada, vale o de antes: dúvida de confiança e pechincha chamam a equipe; o resto é "não entendi".
  const tratarVenda = (x) => {
    if (vendedora) { vender(x); return true; }
    if (['pechincha', 'desconfianca'].includes(x.intencao)) { humano(); return true; }
    return false;
  };
  const tratarIntencao = (e) => {
    switch (e.intencao) {
      case 'cancelar': cancelar(); return true;
      case 'pergunta_robo': souAssistente(); return true;
      case 'grupo': if (!mandarGrupo()) return false; if (estado !== 'inicio') reperguntar(); return true;
      case 'opiniao_festa': opinar(evento(e.evento_id) ?? evento(c.evento_id)); return true;
      case 'objecao_preco': case 'pechincha': case 'vai_pensar': case 'desconfianca': return tratarVenda(e);
      case 'agradecimento': msg('de_nada'); if (estado !== 'inicio') reperguntar(); return true;
      case 'saudacao': if (estado === 'inicio') return false; reperguntar(); return true; // "oi" no meio do pedido não é erro
      case 'humano': case 'duvida_outra': humano(); return true;
      case 'listar_eventos': listar(); if (estado !== 'inicio') reperguntar(); return true;
      case 'duvida_evento': duvida(e.evento_id); fechar(evento(e.evento_id) ?? evento(c.evento_id) ?? unico()); return true;
      case 'vender': iniciarVenda(e.evento_id); return true;
      default: return false;
    }
  };
  const iniciarCompra = (eventoId, qtd) => {
    if (!eventos.length) return humanoSemEventos();
    const e = evento(eventoId) ?? evento(c.evento_id) ?? unico();
    if (qtd) c.quantidade_pedida = qtd;
    if (!e) {
      estado = 'escolhendo_evento';
      delete c.menu_ev;
      return msg('escolher_evento', { lista_eventos: festas() });
    }
    if (c.evento_id !== e.id) { delete c.setor_i; delete c.setor; }
    c.evento_id = e.id;
    c.evento_nome = e.nome;
    const s = setoresAVenda(e, agora);
    if (!s.length) {
      msg('esgotado', { evento: e.nome });
      return humano();
    }
    if (!s.some((x) => x.i === c.setor_i)) {
      if (s.length > 1) return pedirSetor(e);
      escolherSetor(s[0]);
    }
    const q = c.quantidade_pedida;
    if (q >= 1 && q <= MAX_QTD) return irParaPagamento(e, q);
    pedirQtd(e);
  };
  const loteTxt = (e) => {
    let l = nomeLote(loteAtual(e, agora));
    if (vendedora) l = l.replace(/^a partir de R\$\s?[\d.,]*\d(, )?/i, ''); // "R$ 266,00 (a partir de R$ 266,00)" só confunde
    if (vendedora && c.disse_lote === e.id) return ''; // "sem taxa" uma vez só na conversa
    if (vendedora && l) c.disse_lote = e.id;
    return l ? ` (${l})` : ''; };
  const varsMenu = (e, m) => {
    const f = opcoesFaladas(m);
    return { dias: f.dias, preco_min: f.preco_min, opcoes: m.porDia ? `${f.dias}, a partir de ${f.preco_min}` : f.texto, umDia: f.umDia };
  };
  const pedirSetor = (e, ids) => {
    estado = 'escolhendo_setor';
    if (vendedora) {
      const m = menuDeOpcoes(setoresAVenda(e, agora).filter((x) => !ids || ids.includes(x.i)));
      c.menu = m.ids;
      const v = varsMenu(e, m);
      const lote = loteTxt(e);
      return msg(m.porDia ? 'escolher_dia' : 'escolher_setor', { evento: nomeFalado(e.nome), lote, lista_setores: m.lista, ...v, lote_fim: v.umDia ? lote : '', abre: v.umDia ? `Dia ${v.umDia.dia} tem` : `No ${nomeFalado(e.nome)}${lote} tem` });
    }
    const lista = setoresAVenda(e, agora).map((x, n) => `${n + 1} - ${x.nome} — ${formatarPreco(x.preco)}`).join('\n');
    msg('escolher_setor', { evento: e.nome, lote: loteTxt(e), lista_setores: lista });
  };
  const escolherSetor = (x) => {
    c.setor_i = x.i;
    c.setor = x.nome || undefined;
  };
  // ── dia e tipo do jeito que o cliente fala (vendedora): "destino dia 30", "29 masculino" ──
  const escolherOpcoes = (e, xs) => {
    c.falhas = 0;
    if (xs.length > 1) return pedirSetor(e, xs.map((x) => x.i));
    delete c.menu;
    escolherSetor(xs[0]);
    iniciarCompra(e.id);
  };
  const outrasNoDia = (e, dia) => eventos.filter((x) => x.id !== e?.id && opcoesDoDia(x, dia, agora).length);
  const abrirDia = (e, dia) => {
    delete c.menu_ev; delete c.menu; delete c.setor_i; delete c.setor;
    c.evento_id = e.id;
    c.evento_nome = e.nome;
    if (!dia) return iniciarCompra(e.id);
    c.dia = dia;
    const xs = opcoesDoDia(e, dia, agora);
    if (xs.length) return escolherOpcoes(e, opcoesPorTexto(xs, t, e.nome) ?? xs);
    // Não tem esse dia: diz com todas as letras, mostra quem tem e os dias que existem.
    const outras = outrasNoDia(e, dia).map((x) => x.nome.trim());
    const vars = { dia: dia.dia, evento: e.nome.trim(), outras: outras.length ? `${vendedora ? '' : '\n'}Dia ${dia.dia} eu tenho ${outras.join(' e ')}` : '' };
    c.falhas = 0;
    if (!temOpcaoPorDia(e, agora)) {
      estado = 'inicio';
      msg('dia_unico', { ...vars, outras: vars.outras && `\n${vars.outras}`, data: varsEvento(e, agora).data });
      return fechar(e);
    }
    estado = 'escolhendo_setor';
    const m = menuDeOpcoes(setoresAVenda(e, agora));
    c.menu = m.ids;
    msg('sem_dia', { ...vars, evento: nomeFalado(e.nome), lista_setores: m.lista, ...varsMenu(e, m) });
  };
  const eventosDoDia = (dia) => {
    const es = outrasNoDia(null, dia);
    if (es.length === 1) return abrirDia(es[0], dia);
    estado = 'escolhendo_evento';
    c.falhas = 0;
    if (!es.length) {
      delete c.menu_ev;
      msg('sem_evento_dia', { dia: dia.dia });
      return msg('escolher_evento', { lista_eventos: festas() });
    }
    c.dia = dia;
    c.menu_ev = es.map((x) => x.id);
    msg('eventos_do_dia', { dia: dia.dia, lista_eventos: es.map((x) => `${nomeFalado(x.nome)} a partir de ${formatarPreco(Math.min(...opcoesDoDia(x, dia, agora).map((o) => o.preco)))}`).join(' e ') });
  };
  // true = a mensagem escolheu dia, festa ou tipo de ingresso.
  const escolhaFalada = () => {
    if (!['inicio', 'escolhendo_evento', 'escolhendo_setor', 'escolhendo_qtd'].includes(estado)) return false;
    if (/\b(vend(er|o)|horas?|horario|atrac\w*|canta|toca)\b/.test(normalizar(t))) return false;
    const op = opcaoMenu(t);
    const citado = acharEvento(t, eventos);
    if (estado === 'escolhendo_evento' && c.menu_ev) {
      const e = evento(c.menu_ev[opcaoFalada(t, c.menu_ev.length) - 1]);
      if (e) { abrirDia(e, c.dia); return true; }
    }
    const atual = ['escolhendo_setor', 'escolhendo_qtd'].includes(estado) ? evento(c.evento_id) : null;
    const naLista = estado === 'escolhendo_setor' && atual;
    const s = atual ? setoresAVenda(atual, agora) : [];
    if (naLista && c.menu) {
      const ids = c.menu[opcaoFalada(t, c.menu.length) - 1];
      const xs = s.filter((x) => ids?.includes(x.i));
      if (xs.length) { escolherOpcoes(atual, xs); return true; }
    }
    // Não tem menu numerado: "30" sozinho é o dia; "2" sem dia 2 à venda é a quantidade.
    const porDias = s.some((x) => dataDaOpcao(x.nome));
    const temDia = (d) => s.some((x) => dataDaOpcao(x.nome)?.dia === d);
    const solto = naLista && porDias ? [...normalizar(t).matchAll(/\b(\d{1,2})\b(?! ?(ingress|entrada|x\b|pessoa))/g)].map((m) => Number(m[1])).find(temDia) : null; // "29 masculino"
    const dia = diaPedido(t) ?? (solto ? { dia: solto, mes: null } : naLista && porDias && op > MAX_QTD && op <= 31 ? { dia: op, mes: null } : null);
    if (!dia && op >= 1 && op <= MAX_QTD && (naLista || estado === 'escolhendo_evento')) {
      c.quantidade_pedida = op;
      if (naLista) pedirSetor(atual, c.menu?.flat()); else reperguntar();
      return true;
    }
    if (dia) {
      const q = op ? null : extrairQuantidade(t);
      if (q >= 1 && q <= MAX_QTD) c.quantidade_pedida = q;
      const e = citado ?? atual;
      if (e) abrirDia(e, dia); else eventosDoDia(dia);
      return true;
    }
    if (citado && c.dia && citado.id !== atual?.id && (atual || c.menu_ev)) { abrirDia(citado, c.dia); return true; }
    if (naLista) {
      const visiveis = c.menu ? s.filter((x) => c.menu.flat().includes(x.i)) : s;
      const xs = opcoesPorTexto(visiveis, t, atual.nome);
      if (xs && (xs.length < visiveis.length || xs.length === 1)) { escolherOpcoes(atual, xs); return true; }
    }
    return false;
  };
  const precoEscolhido = (e) => setoresAVenda(e, agora).find((x) => x.i === c.setor_i)?.preco;
  const pedirQtd = (e) => {
    estado = 'escolhendo_qtd';
    c.disse_preco = precoEscolhido(e);
    msg('pedir_qtd', { opcao: `O ${c.setor ? opcaoFaladaNome(c.setor) : nomeFalado(e.nome)}`, evento: e.nome + (c.setor ? ` (${c.setor})` : ''), preco: formatarPreco(precoEscolhido(e)) + loteTxt(e) });
    const promo = promosAtivas(e, agora).map((p) => p.texto.trim()).join('\n🔥 ');
    if (promo) msg('promo_evento', { promo });
  };
  const irParaPagamento = (e, q) => {
    const preco = precoEscolhido(e);
    if (preco === undefined) { delete c.setor_i; return iniciarCompra(e.id, q); } // lote virou e o setor saiu
    const pct = descontoPara(e, q, agora);
    c.quantidade = q;
    c.total = totalPedido(preco, q, pct);
    c.desconto = pct || undefined;
    c.lote = nomeLote(loteAtual(e, agora)) || undefined;
    delete c.quantidade_pedida;
    estado = 'escolhendo_pagamento';
    pedirPagamento();
  };
  const iniciarVenda = (eventoId) => {
    estado = 'venda_coletando';
    c = { falhas: 0, venda: {} };
    const e = evento(eventoId);
    if (e) {
      c.venda.evento_texto = e.nome;
      c.venda.etapa = 'quantidade';
      return msg('venda_qtd');
    }
    c.venda.etapa = 'evento';
    msg('venda_evento');
  };

  // ── mídia ──
  if (midia) {
    const comprovante = midia.tipo === 'imagem' || (midia.tipo === 'documento' && /pdf/i.test(midia.mimetype ?? 'pdf'));
    if (!comprovante) {
      msg('midia_nao_suportada');
      return fim();
    }
    if (estado === 'aguardando_comprovante' && c.pix_auto) {
      // O pedido continua esperando: só assim o robô segue olhando o extrato (09). Quem confirma é o dinheiro na conta.
      efeitos.atualizarPedido = { id: c.pedido_id, comprovante_url: midia.url ?? midia.ref ?? null };
      admin.push({ ...midia, texto: textoBot(textos, 'admin_comprovante_auto', { ...vPedido(), canal: ctx.canal, contato }) });
      msg('pix_comprovante_auto', { total_pix: formatarPreco(c.total) });
      return fim();
    }
    if (estado === 'aguardando_comprovante') {
      efeitos.atualizarPedido = { id: c.pedido_id, comprovante_url: midia.url ?? midia.ref ?? null, status: 'coletando_dados' };
      admin.push({ ...midia, texto: textoBot(textos, 'admin_comprovante', { ...vPedido(), canal: ctx.canal, contato }) });
      estado = 'coletando_dados';
      msg('comprovante_recebido', { ...vPedido(), item_telefone: querTelefone ? '\n• Telefone com DDD' : '', pede_telefone: querTelefone ? ', e o telefone com DDD' : '' });
      return fim();
    }
    // Mídia fora de hora (outro comprovante, print...): repassa para um humano.
    admin.push({ ...midia, texto: `📎 Anexo de ${ctx.canal} · ${contato} (${ctx.nome ?? ''}) no estado ${estado}` });
    humano();
    return fim();
  }
  if (!t) return fim();

  // ── intenções globais (keywords, valem em qualquer estado) ──
  const g = intencaoGlobal(t);
  if (g === 'cancelar') { cancelar(); return fim(); }
  if (g === 'humano') { humano(); return fim(); }
  if (g === 'listar_eventos') { listar(); if (estado !== 'inicio') reperguntar(); return fim(); }
  if (g === 'pergunta_robo') { souAssistente(); return fim(); }
  if (g === 'opiniao_festa') { opinar(acharEvento(t, eventos) ?? evento(c.evento_id)); return fim(); }
  // Pedido feito e algo deu errado: lembrar o link de novo irrita. Chama gente.
  if (vendedora && /^(aguardando_|coletando_)/.test(estado)) {
    const n = normalizar(t);
    if (/\b(errad[oa]|erro|problema|nao (funciona|funcionou|abre|abriu|consigo|consegui|vai|foi)|recusad[oa]|estorn\w*|reembols\w*|devolv\w*|golpe)\b/.test(n)) {
      humano();
      mensagens.length = 0;
      msg('problema');
      return fim();
    }
    if (estado.startsWith('aguardando_') && /^(ok(ay)?|ta( bom| certo)?|blz|beleza|certo|combinado|valeu|vlw|obrigad[oa]|show|vou pagar.*|ja pago|pera( ai)?|um minuto|1 min\w*)[!.\s]*$/.test(n)) { msg('combinado'); return fim(); }
  }
  if (vendedora && !['coletando_dados', 'venda_coletando'].includes(estado)) {
    // "o que tá pesando mais?" -> "o valor"
    const motivo = c.perguntou_motivo && /\b(valor|preco|grana|dinheiro|caro)\b/.test(normalizar(t)) ? 'objecao_preco' : null;
    delete c.perguntou_motivo;
    const o = objecao(t) ?? motivo;
    const esperando = estado.startsWith('aguardando_'); // "te aviso quando pagar" não é "vou pensar"
    if (o && !(esperando && o === 'vai_pensar')) { vender({ intencao: o, evento_id: acharEvento(t, eventos)?.id }); return fim(); }
    // "quer garantir o seu?" -> "quero"
    const aceitou = c.ofereceu && estado === 'inicio' && !diaPedido(t) && /^(si+m*|s+|quero+|bora|claro|pode( ser)?|vou( querer)?|vamos|manda|fechou|aham|uhum|isso|consegui|ainda (quero|vou|to))\b/.test(normalizar(t));
    const recusou = c.ofereceu && estado === 'inicio' && /^(nao|nn?|agora nao|deixa|desisti|infelizmente|acabou nao)\b/.test(normalizar(t)) && !diaPedido(t) && !acharEvento(t, eventos);
    delete c.ofereceu;
    if (aceitou) { iniciarCompra(c.evento_id, extrairQuantidade(t) ?? (c.retomado_em ? c.quantidade : null)); return fim(); }
    if (recusou) { delete c.pensou_em; msg('recusou'); return fim(); }
    if (escolhaFalada()) return fim();
    // "tá querendo ir pra qual festa?" -> "destino"
    const citada = estado === 'inicio' && c.perguntou_festa && !t.includes('?') && !atalhosDeDuvida(t, eventos) && acharEvento(t, eventos);
    delete c.perguntou_festa;
    if (citada) { iniciarCompra(citada.id, extrairQuantidade(t)); return fim(); }
  }
  if (g === 'grupo' && mandarGrupo()) { if (estado !== 'inicio') reperguntar(); return fim(); }

  switch (estado) {
    case 'inicio': {
      // Logo depois da lista, "2" ou "o segundo" é o evento da lista (e não o atalho "vender").
      const daLista = c.listou ? eventos[(opcaoMenu(t) ?? opcaoFalada(t, eventos.length)) - 1] : null;
      delete c.listou;
      if (daLista) { c.falhas = 0; iniciarCompra(daLista.id); break; }
      const op = vendedora ? null : opcaoMenu(t);
      if (op === 1) iniciarCompra();
      else if (op === 2) iniciarVenda();
      else if (op === 3) listar();
      else if (op === 4) humano();
      else {
        const e = extrair();
        if (e.intencao === 'comprar') { c.falhas = 0; iniciarCompra(e.evento_id, e.quantidade); }
        else if (tratarIntencao(e)) { /* tratado */ }
        else if (e.intencao === 'saudacao' || e.confianca >= CONFIANCA_MIN) boasVindas();
        else falha();
      }
      break;
    }
    case 'escolhendo_evento': {
      const op = opcaoMenu(t) ?? opcaoFalada(t, eventos.length);
      let e = op ? eventos[op - 1] : acharEvento(t, eventos);
      if (!e) {
        const x = extrair();
        if ([...INTENCOES_VENDA, 'opiniao_festa'].includes(x.intencao) && tratarIntencao(x)) break; // "o Oboé é bom?" não é escolha
        e = evento(x.evento_id);
        if (!e && tratarIntencao(x)) break;
      }
      if (e) { c.falhas = 0; iniciarCompra(e.id); } else falha();
      break;
    }
    case 'escolhendo_setor': {
      const e = evento(c.evento_id);
      if (!e) { iniciarCompra(); break; }
      const s = setoresAVenda(e, agora);
      const op = opcaoMenu(t) ?? opcaoFalada(t, s.length);
      const n = normalizar(t);
      const x = op ? s[op - 1] : s.find((z) => n.includes(normalizar(z.nome)));
      if (x) { c.falhas = 0; escolherSetor(x); iniciarCompra(e.id); break; }
      const r = extrair();
      if (!tratarIntencao(r)) falha();
      break;
    }
    case 'escolhendo_qtd': {
      let q = extrairQuantidade(t);
      if (q === null) {
        const x = extrair();
        if (vendedora && INTENCOES_VENDA.includes(x.intencao)) { tratarIntencao(x); break; }
        if (x.quantidade) q = x.quantidade;
        else if (tratarIntencao(x)) break;
      }
      if (q === null) falha();
      else if (q < 1 || q > MAX_QTD) msg('qtd_invalida', { max: MAX_QTD });
      else { c.falhas = 0; irParaPagamento(evento(c.evento_id), q); }
      break;
    }
    case 'escolhendo_pagamento': {
      const n = normalizar(t);
      const op = vendedora ? null : opcaoMenu(t);
      const e = evento(c.evento_id);
      // "no cartão" tem dois caminhos: pergunta qual, uma vez.
      const escolhendoCartao = c.qual_cartao;
      delete c.qual_cartao;
      const pediuParcelado = /\b(parcel\w*|vezes|\d{1,2} ?x|dividir|dividido)\b/.test(n) || (escolhendoCartao && /\b(nosso|seu|voces|vcs|primeir[oa])\b/.test(n));
      const pediuSite = /\b(site|link|oficial)\b/.test(n) || n.includes(normalizar(ticketeira(e))) || (escolhendoCartao && /\bsegund[oa]\b/.test(n));
      if (vendedora && parcelado() && !pediuParcelado && !pediuSite && !/\bpix\b/.test(n) && /\b(cartao|credito|debito)\b/.test(n)) {
        c.qual_cartao = true;
        c.falhas = 0;
        for (const texto of falasBot(textos, 'qual_cartao', true, vPedido())) mensagens.push({ tipo: 'texto', texto });
      } else if (parcelado() && (op === 3 || pediuParcelado)) {
        // Cartão parcelado: o pedido nasce agora; o 10 (InfinitePay) gera o link em segundos e manda no privado.
        efeitos.novoPedido = { evento_id: e.id, quantidade: c.quantidade, valor_total: c.total, forma: 'cartao', status: 'aguardando_comprovante', ...(c.setor && { setor: c.setor }), ...(c.lote && { lote: c.lote }) };
        estado = 'aguardando_cartao';
        c.falhas = 0;
        delete c.pix_auto;
        c.cartao_auto = true;
        msg('cartao_gerando', vPedido());
      } else if (op === 2 || /\bpix\b/.test(n)) {
        // Pix automático: valor único entre os pedidos esperando (1 centavo a menos se repetir).
        const auto = pixAutoAtivo(cfg, e.id, contato);
        if (auto) { c.total = valorUnico(c.total, ctx.pix_pendentes ?? []); c.pix_auto = true; } else delete c.pix_auto;
        efeitos.novoPedido = { evento_id: e.id, quantidade: c.quantidade, valor_total: c.total, forma: 'pix', status: 'aguardando_comprovante', ...(c.setor && { setor: c.setor }), ...(c.lote && { lote: c.lote }) };
        estado = 'aguardando_comprovante';
        c.falhas = 0;
        msg('resumo_pix', { ...vPedido(), resumo: `${c.quantidade} ${c.quantidade > 1 ? 'ingressos' : 'ingresso'} do ${nomeFalado(e.nome)}${c.setor ? `, ${opcaoFaladaNome(c.setor)}` : ''}` });
        if (auto) {
          fixa(String(cfg.pix_auto_chave), 'chave Pix');
          msg('pix_instrucao_auto', { pix_titular: cfg.pix_auto_titular ?? '', pix_banco: cfg.pix_auto_banco || 'Mercado Pago', total_pix: formatarPreco(c.total) });
        } else {
          fixa(String(cfg.pix_chave ?? ''), 'chave Pix');
          // Instagram pela API oficial recebe a foto direto, como o WhatsApp: o pedido do comprovante é o mesmo.
          msg('pix_instrucao', { pix_titular: cfg.pix_titular ?? '', pix_banco: cfg.pix_banco ?? '' });
        }
      } else if (op === 1 || pediuSite || /\b(cartao|credito)\b/.test(n)) {
        msg('enviar_link');
        fixa(e.link_compra, 'link de compra');
        if (e.link_pix_sem_taxa) {
          msg('link_pix_sem_taxa');
          fixa(e.link_pix_sem_taxa, 'link Pix sem taxa');
        }
        msg('link_fim');
        estado = 'inicio';
        c = {};
      } else {
        const x = extrair();
        if (!tratarIntencao(x)) falha();
      }
      break;
    }
    case 'aguardando_comprovante': {
      const a = atalhos(t, eventos);
      if (!(a && ['duvida_evento', 'vender'].includes(a.intencao) && tratarIntencao(a))) lembrarPix();
      break;
    }
    case 'aguardando_cartao': {
      const a = atalhos(t, eventos);
      if (!(a && ['duvida_evento', 'vender'].includes(a.intencao) && tratarIntencao(a))) msg('lembrar_cartao');
      break;
    }
    case 'coletando_dados': {
      // Pede tudo numa mensagem só, mas aceita aos poucos: guarda o que veio e cobra só o que falta.
      const x = extrairDados(t, { telefone: querTelefone });
      const d = (c.dados ??= {});
      const up = {};
      if (x.nome && !d.nome) up.nome = d.nome = x.nome;
      if (x.cpf) { d.cpf_mascarado = mascararCpf(x.cpf); up.cpf = formatarCpf(x.cpf); } // CPF inteiro só em pedidos
      if (x.email && validarEmail(x.email)) up.email = d.email = x.email;
      if (x.telefone) up.telefone = d.telefone = x.telefone;
      if (!querTelefone && !d.telefone) up.telefone = d.telefone = contato;
      const v = vPedido();
      const falta = [!d.nome && 'nome completo', !d.cpf_mascarado && 'CPF', !d.email && `e-mail da sua conta na ${v.ticketeira}`, !d.telefone && 'telefone com DDD'].filter(Boolean);
      if (!falta.length) {
        up.status = 'aguardando_validacao';
        estado = 'aguardando_validacao';
        // Pix automático e cartão só chegam aqui com o dinheiro confirmado.
        msg(vendedora && (c.pix_auto || c.cartao_auto) ? 'dados_ok' : 'aguardando_validacao', v);
        const e = evento(c.evento_id);
        admin.push({ tipo: 'texto', texto: textoBot(textos, 'admin_validar', { ...v, ticketeira_admin: e?.ticketeira || 'não cadastrada', nome_cliente_completo: d.nome, cpf_mascarado: d.cpf_mascarado, email: d.email, telefone: d.telefone }) });
      } else {
        if (x.cpfInvalido && !d.cpf_mascarado) msg('cpf_invalido');
        msg('dados_faltando', { faltando: falta.length > 1 ? `${falta.slice(0, -1).join(', ')} e ${falta.at(-1)}` : falta[0] });
      }
      if (Object.keys(up).length) efeitos.atualizarPedido = { id: c.pedido_id, ...up };
      break;
    }
    case 'aguardando_validacao': {
      const a = atalhos(t, eventos);
      if (a?.intencao === 'agradecimento') msg('de_nada');
      else msg('ainda_validando', vPedido());
      break;
    }
    case 'venda_coletando': {
      const v = (c.venda ??= { etapa: 'evento' });
      if (v.etapa === 'evento') {
        v.evento_texto = acharEvento(t, eventos)?.nome ?? t;
        v.etapa = 'quantidade';
        msg('venda_qtd');
      } else if (v.etapa === 'quantidade') {
        const q = extrairQuantidade(t);
        if (q >= 1) { v.quantidade = q; v.etapa = 'setor'; msg('venda_setor'); } else msg('venda_qtd');
      } else if (v.etapa === 'setor') {
        v.setor = t;
        v.etapa = 'valor';
        msg('venda_valor');
      } else {
        const valor = lerValor(t);
        if (valor === null) { msg('venda_valor'); break; }
        efeitos.novaOferta = { evento_texto: v.evento_texto, quantidade: v.quantidade, setor: v.setor, valor_pedido: valor };
        admin.push({ tipo: 'texto', texto: textoBot(textos, 'admin_venda', { canal: ctx.canal, contato, nome: ctx.nome ?? '', evento_texto: v.evento_texto, quantidade: v.quantidade, setor: v.setor, valor: formatarPreco(valor) }) });
        msg('venda_registrada');
        estado = 'inicio';
        c = {};
      }
      break;
    }
    default:
      estado = 'inicio';
      c = {};
      boasVindas();
  }
  return fim();
}

// "que horas é o Destino" pergunta; "destino" escolhe.
const atalhosDeDuvida = (t, eventos) => { const i = atalhos(t, eventos)?.intencao; return !!i && i !== 'comprar'; };

// "R$ 1.250,50", "250", "200 reais" -> número
export function lerValor(texto) {
  const m = String(texto).match(/\d[\d.,]*/);
  if (!m) return null;
  let s = m[0];
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}
