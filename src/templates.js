// Textos padrão do bot e renderização de templates.
// Fonte única: db/mensagens.sql é gerado daqui (scripts/build-workflows.mjs) e o
// dono edita no NocoDB. Se uma linha sumir do banco, vale o padrão abaixo.

export const TEXTOS_PADRAO = {
  // Com a conversa humanizada (config humanizar), estes textos são o rascunho que a IA reescreve;
  // sem ela, ou se a IA falhar, saem como estão. Valores e links saem sempre exatos.
  boas_vindas: 'Oi{nome_cliente}! Aqui é {atendente}, da BF Tickets 😊\nTá procurando ingresso pra algum evento ou quer vender o seu?',
  escolher_evento: 'Massa! Pra qual evento?\n\n{lista_eventos}\n\nPode mandar o número ou o nome.',
  sem_eventos: 'No momento a gente não tem evento à venda por aqui 😕 Vou chamar alguém da equipe pra te ajudar, tá?',
  pedir_qtd: '{evento} tá {preco} cada.\nQuantos ingressos você quer?',
  qtd_invalida: 'Me diz só a quantidade de ingressos, de 1 a {max} 😉',
  escolher_pagamento: 'Fechado: {quantidade}x {evento} = {total}.\nComo prefere pagar: no link (cartão) ou no Pix?',
  escolher_pagamento_parcelado: 'Fechado: {quantidade}x {evento} = {total}.\nComo prefere pagar?\n\n1 - No link da {ticketeira} (cartão)\n2 - No Pix\n3 - Parcelado em até 12x no cartão, pelo nosso link de pagamento (sem a taxa da {ticketeira}; os juros do parcelamento ficam por sua conta)',
  cartao_gerando: 'Show! Tô gerando seu link de pagamento de {total}, chega aqui em instantes 💳',
  cartao_link: 'Prontinho! Aqui seu link pra pagar {total} no cartão, em até 12x 👇\nÉ o link oficial da InfinitePay, em nome de Guilherme Santos Seixas, um dos donos da BF Tickets 🔒\nAssim que o pagamento cair eu te aviso por aqui 😉',
  lembrar_cartao: 'Seu link de pagamento tá aqui em cima 👆 Assim que o pagamento cair eu te aviso na hora 😉',
  cartao_link_erro: 'Tive um probleminha pra gerar seu link 😕 Já chamei o pessoal aqui, te mandam rapidinho!',
  cartao_confirmado: 'Pagamento no cartão recebido, valeu! ✅\nPra emitir seu ingresso, me manda numa mensagem só:\n\n• Nome completo\n• CPF\n• E-mail da sua conta na {ticketeira}{item_telefone}\n\n⚠️ O ingresso chega pela {ticketeira}, então usa o mesmo e-mail da sua conta lá, tá?',
  enviar_link: 'Show! Aqui o link oficial pra você garantir o seu 👇',
  link_pix_sem_taxa: 'E se preferir, esse é o link do avulso no Pix, sem taxa 💸👇',
  link_fim: 'Qualquer dúvida é só chamar 😉',
  resumo_pix: 'Fechou! Seu pedido:\n🎟 {evento}\n🔢 {quantidade} ingresso(s)\n💰 Total: {total}\n\nA chave Pix vai aqui embaixo 👇',
  pix_instrucao: 'Tá no nome de {pix_titular} ({pix_banco}).\nAssim que pagar, me manda o comprovante por aqui (foto ou print) 😉',
  // Era o texto do Instagram no tempo do ManyChat; fica para não sumir do painel quem editou.
  pix_titular: 'Tá no nome de {pix_titular} ({pix_banco}).',
  lembrar_comprovante: 'Tô aguardando o comprovante do Pix (foto ou print) pra seguir com seu pedido 😉',
  // Pix automático (Mercado Pago): o robô confirma sozinho quando o valor exato cai.
  pix_instrucao_auto: 'Tá no nome de {pix_titular} ({pix_banco}).\n⚠️ Faz o Pix de exatamente {total_pix} que eu confirmo aqui sozinha assim que cair 😉',
  lembrar_pix_auto: 'Tô de olho aqui: assim que o Pix de {total_pix} cair eu te aviso na hora 😉 Se já pagou e não confirmou em alguns minutos, me manda o comprovante.',
  pix_valor_diferente: 'Opa, caiu um Pix de {valor} aqui, mas o seu pedido é de {total} 🤔\nConfere o valor, por favor? Se já pagou o valor certo, me manda o comprovante que a equipe confere rapidinho.',
  pix_confirmado: 'Pix recebido, valeu! ✅\nPra emitir seu ingresso, me manda numa mensagem só:\n\n• Nome completo\n• CPF\n• E-mail da sua conta na {ticketeira}{item_telefone}\n\n⚠️ O ingresso chega pela {ticketeira}, então usa o mesmo e-mail da sua conta lá, tá?',
  // {item_telefone} só aparece no Instagram (no WhatsApp o número já é o do cliente).
  comprovante_recebido: 'Recebi o comprovante, valeu! ✅\nPra emitir seu ingresso, me manda numa mensagem só:\n\n• Nome completo\n• CPF\n• E-mail da sua conta na {ticketeira}{item_telefone}\n\n⚠️ O ingresso chega pela {ticketeira}, então usa o mesmo e-mail da sua conta lá, tá?',
  dados_faltando: 'Quase lá! Só falta: {faltando}.',
  cpf_invalido: 'Hmm, esse CPF não parece válido 🤔 Confere e me manda de novo?',
  // Textos do cliente não mostram o número do pedido (só o admin vê, para aprovar).
  aguardando_validacao: 'Prontinho! Seu pedido tá em validação. Assim que a gente conferir o pagamento eu te aviso por aqui 😉',
  ainda_validando: 'Seu pedido ainda tá em validação, já já te aviso! 🙏',
  pedido_aprovado: 'Pagamento confirmado ✅ Seu pedido pro {evento} foi aprovado! O ingresso vai chegar pela {ticketeira} no e-mail que você informou.\n\nValeu por comprar com a BF Tickets! 🎟',
  pedido_recusado: 'Poxa, não consegui validar seu pedido pro {evento}.{motivo}\nSe precisar, é só me chamar.',
  venda_evento: 'Massa! De qual evento é o ingresso que você quer vender?',
  venda_qtd: 'Show! Quantos ingressos você tem?',
  venda_setor: 'Qual o tipo do ingresso (pista, camarote, meia...)?',
  venda_valor: 'E quanto você quer em cada um?',
  venda_registrada: 'Anotado! Alguém da equipe vai te responder por aqui rapidinho 😉',
  info_evento: '{nome}\n📅 {data}\n📍 {local}\n💰 {preco}{extras}\n🔗 {link}',
  // "Setor" é nome interno do cadastro (tipo de ingresso, dia...): nunca aparece para o cliente.
  escolher_setor: '{evento}{lote}: qual desses você quer?\n\n{lista_setores}',
  escolher_dia: '{evento}{lote}: qual dia você quer ir?\n\n{lista_setores}',
  sem_dia: 'Dia {dia} eu não tenho ingresso pro {evento}.{outras}\nNo {evento} eu tenho esses:\n\n{lista_setores}\n\nQual você prefere?',
  dia_unico: 'O {evento} é só {data}, dia {dia} não tem.{outras}',
  eventos_do_dia: 'Dia {dia} eu tenho essas:\n\n{lista_eventos}\n\nQual você quer?',
  sem_evento_dia: 'Dia {dia} eu não tenho festa à venda.',
  promo_evento: '🔥 {promo}',
  esgotado: 'Poxa, os ingressos do {evento} esgotaram por aqui 😕',
  lista_eventos: 'Ó os eventos com ingresso à venda:\n\n{lista_eventos}',
  nao_entendi: 'Hmm, não peguei muito bem 😅',
  chamando_humano: 'Vou chamar alguém da equipe pra continuar com você, só um instante! 🙏',
  cancelado: 'Beleza, cancelei. Se quiser recomeçar é só mandar um oi 😉',
  midia_nao_suportada: 'Por aqui só consigo ler texto, foto ou PDF 🙈 Me manda por escrito?',
  // Sai sempre exatamente assim (a IA não reescreve): o cliente perguntou se fala com um robô.
  link_grupo: 'Entra no nosso grupo do WhatsApp! É lá que a gente solta as festas e as promoções primeiro 👇\n{link_grupo}',
  sou_assistente: 'Sou {atendente}, assistente virtual da BF Tickets 🤖 Te ajudo com ingressos por aqui, mas se preferir falar com alguém da equipe é só dizer!',
  // O cliente perguntou o que a gente acha da festa: a opinião é a de quem foi, no site da BF.
  opiniao_festa: 'Melhor que a minha opinião é a de quem já foi 👀\nNo nosso site tem tudo, com as notas de quem foi nas festas: https://valeorole.com.br',
  // Ana vendedora: {opcoes} vem do cadastro (setor mais barato, promoção, parcelamento). Só argumento verdadeiro.
  vendas_caro: 'Te entendo.{opcoes}',
  vendas_pechincha: 'Desconto por conta própria eu não consigo dar, mas já passei seu pedido pra equipe ver.{opcoes}',
  vendas_pensar: 'Tranquilo, sem pressa. Só lembrando que o ingresso só fica garantido depois do pagamento.\nO que tá pesando mais pra você: o valor, a data ou ter companhia?',
  vendas_confianca: 'Tá certo em perguntar. A BF Tickets é de Salvador e o ingresso chega pela {ticketeira}, direto pra você.\nSe ficar mais tranquilo, dá pra pagar pelo link oficial da {ticketeira}.\nE no nosso site tem as notas de quem já foi nas festas: https://valeorole.com.br',
  // Dia seguinte de quem disse "vou pensar" (src/retomar.js). Sai como está; cada linha é um balão.
  retomar_cliente: 'Oii, tudo bem?\nConseguiu decidir sobre o {evento}?\nSe ainda quiser, já adianto o seu por aqui',
  recusou: 'Tranquilo, sem problema. Se mudar de ideia é só me chamar.',
  retomar_setor: 'Qual desses você quer?',
  retomar_qtd: 'Quantos ingressos você quer?',
  retomar_pagamento: 'Quer fechar no Pix ou no link (cartão)?',
  retomar_pagamento_parcelado: 'Quer fechar no Pix, no link (cartão) ou parcelado?',
  puxar_compra: 'Quer garantir o seu pro {evento}?',
  de_nada: 'Imagina! Qualquer coisa é só chamar 😉',
  // avisos ao admin
  admin_comprovante: '🧾 Comprovante recebido — pedido #{pedido_id}\n{canal} · {contato}\n{quantidade}x {evento} = {total}\n\nAinda faltam os dados do cliente. O aviso pra aprovar chega em seguida.',
  admin_cartao_confirmado: '💳 Cartão confirmado sozinho (InfinitePay) — pedido #{pedido_id}\n{canal} · {contato}\n{quantidade}x {evento} = {total} ({parcelas}x; cliente pagou {valor_pago} com juros)\n\nAinda faltam os dados do cliente. O aviso pra aprovar chega em seguida.',
  admin_cartao_erro: '⚠️ Não consegui gerar o link da InfinitePay do pedido #{pedido_id} ({canal} · {contato}, {total}).\nMotivo: {motivo}\nManda o link na mão pra ele.',
  admin_cartao_valor_diferente: '⚠️ A InfinitePay diz que o pedido #{pedido_id} foi pago, mas a cobrança foi de {valor} e o pedido é de {total}. O pedido NÃO foi confirmado: confere no app.',
  admin_pix_confirmado:'💸 Pix confirmado sozinho (Mercado Pago) — pedido #{pedido_id}\n{canal} · {contato}\n{quantidade}x {evento} = {total}\n\nAinda faltam os dados do cliente. O aviso pra aprovar chega em seguida.',
  admin_pix_sem_pedido: '💸 Caiu um Pix de {valor} no Mercado Pago que não bate com nenhum pedido esperando. Confere no app e, se for de um cliente, aprova na mão.',
  admin_pix_valor_diferente: '⚠️ Caiu um Pix de {valor} no Mercado Pago, mas o pedido #{pedido_id} esperando é de {total}.\n{canal} · {contato}\nAvisei o cliente pra conferir o valor. O pedido NÃO foi confirmado.',
  admin_validar: '✅ Pedido #{pedido_id} pronto pra validar\n{quantidade}x {evento} = {total}\nTicketeira: {ticketeira_admin}\n{nome_cliente_completo} · CPF {cpf_mascarado}\n{email} · {telefone}\n\n/aprovar {pedido_id}\n/recusar {pedido_id} motivo',
  admin_humano: '🙋 {canal} · {contato} ({nome}) pediu atendente. Bot pausado nesse chat.',
  admin_pechincha: '🔥 Cliente quente pedindo desconto\n{canal} · {contato} ({nome})\n{evento}\n"{fala}"\n\nNão prometi nada. Se quiser fechar, responde direto no chat dele.',
  admin_vai_pensar: '🤔 Cliente ficou de pensar\n{canal} · {contato} ({nome})\n{evento}\n"{fala}"\n\nVale chamar ele depois.',
  admin_venda: '💸 Oferta de venda #{oferta_id}\n{canal} · {contato} ({nome})\nEvento: {evento_texto}\nQtd: {quantidade} · Tipo: {setor} · Valor: {valor}',
  admin_story: '📲 Hora do story! Arte acima, legenda e link abaixo:',
};

export function textoBot(textos, chave, vars = {}) {
  const t = textos?.[chave] ?? TEXTOS_PADRAO[chave] ?? chave;
  return render(t, vars);
}

// {chave} -> valor; chave sem valor fica vazia.
export function render(t, vars = {}) {
  return String(t).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '') + '');
}

const TZ = 'America/Bahia';

export function formatarData(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit' }).format(d);
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
  return `${dia.replace('.', '')} às ${hora}`;
}

export function formatarPreco(v) {
  if (v === null || v === undefined || v === '') return '';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v)).replace(/\s/g, ' ');
}

// Nome da ticketeira de origem do evento (Ticketmaker, Ingresse...) para os textos do cliente.
export function ticketeira(e) {
  return String(e?.ticketeira ?? '').trim() || 'ticketeira oficial do evento';
}

// ── lotes, setores e promoções (eventos.lotes / setores / promos) ──
// lotes: [{nome, precos: [um por setor], ate: ISO|null, esgotado, sem_taxa}]; o vigente é o primeiro que não
// esgotou nem venceu. Evento sem lotes cadastrados = um lote com eventos.preco (cadastro antigo).
// Preço vazio num setor = setor fora deste lote. promos: [{texto, desconto (%), min_qtd, ate}].
const vale = (ate, agora) => !ate || new Date(ate) > new Date(agora ?? Date.now());

export function lotesDe(e) {
  return e?.lotes?.length ? e.lotes : [{ nome: '', precos: [e?.preco ?? 0] }];
}

export function loteAtual(e, agora) {
  return lotesDe(e).find((l) => !l.esgotado && vale(l.ate, agora)) ?? null;
}

// Setores à venda no lote vigente: [{i, nome, preco}]. Evento sem setor: um item com nome ''.
export function setoresAVenda(e, agora) {
  const l = loteAtual(e, agora);
  if (!l) return [];
  const nomes = e?.setores?.length ? e.setores : [''];
  return nomes.map((nome, i) => ({ i, nome, preco: l.precos?.[i] })).filter((s) => s.preco !== null && s.preco !== undefined && s.preco !== '')
    .map((s) => ({ ...s, preco: Number(s.preco) }));
}

export function promosAtivas(e, agora) {
  return (e?.promos ?? []).filter((p) => String(p.texto ?? '').trim() && vale(p.ate, agora));
}

// Maior desconto (%) de promo ativa que vale para essa quantidade.
export function descontoPara(e, qtd, agora) {
  return Math.max(0, ...promosAtivas(e, agora).filter((p) => Number(qtd) >= (Number(p.min_qtd) || 1)).map((p) => Number(p.desconto) || 0));
}

export function totalPedido(preco, qtd, pct = 0) {
  return Math.round(Number(preco) * qtd * (100 - pct)) / 100;
}

// "2º lote, sem taxa"
export function nomeLote(l) {
  return [l?.nome, l?.sem_taxa && 'sem taxa'].filter(Boolean).join(', ');
}

// Preço para texto: "R$ 60,00 (1º lote)" ou "Pista R$ 60,00 · VIP R$ 120,00 (2º lote, sem taxa)".
export function precoTexto(e, agora) {
  const s = setoresAVenda(e, agora);
  if (!s.length) return 'esgotado';
  const lote = nomeLote(loteAtual(e, agora));
  const valores = s.map((x) => `${x.nome ? `${x.nome} ` : ''}${formatarPreco(x.preco)}`).join(' · ');
  return lote ? `${valores} (${lote})` : valores;
}

export function varsEvento(e, agora) {
  if (!e) return {};
  const promo = promosAtivas(e, agora).map((p) => p.texto.trim()).join(' · ');
  const atracoes = String(e.atracoes ?? '').trim();
  const extras = [atracoes && `🎤 ${atracoes}`, promo && `🔥 ${promo}`].filter(Boolean).map((x) => `\n${x}`).join('');
  return {
    nome: e.nome, evento: e.nome, data: formatarData(e.data_evento), local: e.local ?? '', link: e.link_compra ?? '',
    preco: precoTexto(e, agora), lote: nomeLote(loteAtual(e, agora)), promo, atracoes, extras, ticketeira: ticketeira(e),
  };
}

export function listaEventos(eventos) {
  return eventos.map((e, i) => `${i + 1} - ${e.nome} (${formatarData(e.data_evento)})`).join('\n');
}
