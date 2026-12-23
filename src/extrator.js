// Atalhos sem LLM (regex/keywords) e o contrato do LLM extrator.
// O LLM só classifica/extrai; preço, link e textos vêm sempre do banco.

export const INTENCOES = ['comprar', 'vender', 'duvida_evento', 'duvida_outra', 'humano', 'cancelar', 'listar_eventos', 'saudacao', 'agradecimento', 'pergunta_robo', 'grupo', 'opiniao_festa', 'objecao_preco', 'pechincha', 'vai_pensar', 'desconfianca', 'outro'];

export function normalizar(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const NUMEROS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };

// "2", "2 ingressos", "dois", "quero 3 ingressos" -> número
export function extrairQuantidade(texto) {
  const t = normalizar(texto);
  let m = t.match(/^(\d{1,3})(\s*(ingressos?|unidades?|x))?[.!]?$/);
  if (m) return Number(m[1]);
  m = t.match(/\b(\d{1,3})\s*(ingressos?|entradas?)\b/);
  if (m) return Number(m[1]);
  m = t.match(/^(?:quero\s+)?(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(\s+ingressos?)?[.!]?$/);
  if (m) return NUMEROS[m[1]];
  m = t.match(/\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(ingressos?|entradas?)\b/);
  if (m) return NUMEROS[m[1]];
  return null;
}

// Resposta de menu "1", "2)", "opção 2"
export function opcaoMenu(texto) {
  const m = normalizar(texto).match(/^(?:opcao\s*)?(\d{1,2})\s*[).-]?$/);
  return m ? Number(m[1]) : null;
}

const ORDINAIS = { primeir: 1, segund: 2, terceir: 3, quart: 4, quint: 5 };

// Escolha falada numa lista de `total` opções: "o primeiro", "quero a segunda", "pode ser o último".
// Só vale a mensagem inteira; "segunda", "quarta" e "quinta" soltas são dia da semana.
export function opcaoFalada(texto, total) {
  const t = normalizar(texto);
  if (/^(segunda|quarta|quinta)\W*$/.test(t)) return null;
  const m = t.match(/^(?:(?:eu )?(?:quero|prefiro|pode ser) )?(?:(?:o|a|esse|essa) )?(primeir|segund|terceir|quart|quint|ultim)[oa](?: (?:opcao|evento|show|festa|setor|ai|mesmo))*[\s.!]*$/);
  const n = m && (m[1] === 'ultim' ? total : ORDINAIS[m[1]]);
  return n && n <= total ? n : null;
}

const PALAVRAS_VAZIAS = new Set(['show', 'festa', 'evento', 'com', 'para', 'pra', 'dos', 'das', 'the', 'and', 'tour', 'ingresso']);

// Evento citado pelo nome (inteiro ou palavra distintiva de >=4 letras que só um evento tem).
export function acharEvento(texto, eventos) {
  const t = normalizar(texto);
  const inteiro = eventos.filter((e) => t.includes(normalizar(e.nome)));
  if (inteiro.length === 1) return inteiro[0];
  const palavras = (e) => normalizar(e.nome).split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !PALAVRAS_VAZIAS.has(p));
  const achados = eventos.filter((e) => palavras(e).some((p) => new RegExp(`\\b${p}\\b`).test(t)));
  return achados.length === 1 ? achados[0] : null;
}

const KW = {
  // "é robô?", "tô falando com uma pessoa?", "vc é uma IA?" (antes de "humano", que chama atendente)
  pergunta_robo: /\b(falando|conversando) com\s+(um |uma )?(robo|bot|chatbot|ia|inteligencia artificial|maquina|pessoa|humano|humana|gente de verdade|alguem de verdade)\b|\b(voce|vc|tu|ce)\s+(e|eh)\s+(um |uma )?(robo|bot|ia|humano|humana|pessoa|gente|real|maquina|de verdade)\b|\b(isso|aqui)\s+(e|eh)\s+(um |uma )?(robo|bot|ia|automatico)\b|^(e|eh)\s+(um |uma )?(robo|bot|chatbot|ia|humano|humana|pessoa|gente de verdade)\s*\??$/,
  // "link do grupo", "quero entrar no grupo", "me add no grupo", "tem grupo?" (grupo de divulgação no WhatsApp)
  grupo: /\b(link|convite|entrar|entra|entro|participar|add|adiciona|adicionar|coloca|bota)\b.{0,30}\bgrupo\b|\bgrupo\b.{0,25}\b(link|convite|whats|whatsapp|zap|wpp)\b|^(tem |qual (e |o )?)?(o )?grupo\s*\??$/,
  agradecimento: /^(muito\s+)?(obrigad[oa]|obg|brigad[oa]|valeu|vlw|agradecid[oa]|tmj|show|top|massa|perfeito|beleza|blz|ok|okay|certo|combinado|fechou)( (demais|mesmo|viu|ta|!))*[!.\s👍🙏😊❤️]*$/u,
  cancelar: /^(cancelar|cancela|recomecar|reiniciar|menu|sair|voltar ao inicio|comecar de novo)[.!]?$/,
  humano: /\b(atendente|humano|pessoa real|falar com (alguem|uma pessoa|voce)|suporte)\b/,
  listar_eventos: /^(eventos|ver eventos|quais (sao os )?eventos.*|lista de eventos|agenda)\??$/,
  vender: /\b(vender|revender|vendo (meu|minha|um|uma|\d)|repassar)\b/,
  duvida_evento: /\b(quando|que dia|que horas|horario|data|onde|local|endereco|quanto (custa|e|ta|esta)|preco|valor)\b/,
  comprar: /\b(comprar|compra|quero (ingresso|ir)|tem ingresso|ingressos?|garantir)\b/,
  saudacao: /^(oi+|ola|opa|e ai|eai|bom dia|boa tarde|boa noite|hey|hello|salve)[!.,\s]*$/,
};

// Tenta resolver sem LLM. Retorna {intencao?, evento_id?, quantidade?, confianca} ou null.
export function atalhos(texto, eventos = []) {
  const t = normalizar(texto);
  if (!t) return null;
  const evento = acharEvento(t, eventos);
  const quantidade = extrairQuantidade(t);
  const base = { evento_id: evento?.id ?? null, quantidade, confianca: 1 };
  if (KW.cancelar.test(t)) return { ...base, intencao: 'cancelar' };
  if (KW.pergunta_robo.test(t)) return { ...base, intencao: 'pergunta_robo' };
  if (KW.grupo.test(t)) return { ...base, intencao: 'grupo' };
  if (KW.agradecimento.test(t)) return { ...base, intencao: 'agradecimento' };
  if (KW.humano.test(t)) return { ...base, intencao: 'humano' };
  if (KW.listar_eventos.test(t)) return { ...base, intencao: 'listar_eventos' };
  if (KW.saudacao.test(t)) return { ...base, intencao: 'saudacao' };
  if (KW.vender.test(t)) return { ...base, intencao: 'vender' };
  if (KW.duvida_evento.test(t) && !/^\d/.test(t)) return { ...base, intencao: 'duvida_evento' };
  if (KW.comprar.test(t) || evento || quantidade) return { ...base, intencao: 'comprar' };
  return null;
}

// Só intenções globais (estados de coleta: nome/cpf/e-mail/venda não passam pelo LLM).
// "o que você acha do Oboé?", "vale a pena?", "você recomenda?". Com preço no meio é pechincha, não opinião.
const PEDE_OPINIAO = /\b(o que|oque|oq|q|que) (e que )?((vc|voce|ce|tu) )?(ta )?(acha|achou|achando)\b|\bvale a pena\b|\b(vc|voce|ce|tu) (me )?(recomenda|indica)\b|\b(festa|evento|show|role|camarote) (e|eh|foi|vai ser) (mesmo )?(boa|bom|massa|top|legal)\b/;
const FALA_DE_PRECO = /\d|\b(fazer|faz|desconto|preco|valor|pagar|baixar|parcela\w*|pix|cartao|taxa)\b/;
export const pedeOpiniao = (t) => PEDE_OPINIAO.test(t) && !FALA_DE_PRECO.test(t);

// Objeções de quem está quase comprando (a Ana vendedora responde; ver estados.js). O que não cai aqui a IA classifica.
const OBJECOES = {
  desconfianca: /\b(golpe|fake|confiavel|confiaveis|enganar|enganado|(e|eh|isso e|site) seguro|ingresso (falso|verdadeiro))\b/,
  pechincha: /\b(faz|fazer|faria|fecha|deixa)\b.{0,15}\bpor (r\$ ?)?\d{2,}|\b(tem|da|rola|consegue|faz|algum|um)\b.{0,15}\b(desconto|descontinho)\b|\b(melhora|melhorar|baixa|baixar|abaixa|abaixar)\b.{0,15}\b(preco|valor)\b|\b(valor|preco) melhor\b/,
  objecao_preco: /\b(ta|esta|achei|muito|mt|mto|bem|meio|pouco|bastante|ficou)\b.{0,12}\b(caro|cara|salgad[oa]|puxad[oa])\b|^(caro|puxado|salgado)\b|\b(to|tou|estou) (liso|lisa|quebrad[oa]|sem (grana|dinheiro))\b/,
  vai_pensar: /\b(vou|deixa eu|preciso) (pensar|falar com|confirmar com|ver (se|com|aqui|aq|direito|direitinho|certinho))\b|\bvou ver[.!]*$|\b(te|lhe) (falo|aviso|digo|confirmo|chamo)\b/,
};
export const INTENCOES_VENDA = Object.keys(OBJECOES);
export function objecao(texto) {
  const t = normalizar(texto);
  return INTENCOES_VENDA.find((k) => OBJECOES[k].test(t)) ?? null;
}

export function intencaoGlobal(texto) {
  const t = normalizar(texto);
  if (KW.cancelar.test(t)) return 'cancelar';
  if (KW.pergunta_robo.test(t)) return 'pergunta_robo';
  if (KW.humano.test(t)) return 'humano';
  if (KW.listar_eventos.test(t)) return 'listar_eventos';
  if (KW.grupo.test(t)) return 'grupo';
  if (pedeOpiniao(t)) return 'opiniao_festa';
  return null;
}

// ── API da OpenAI (POST /v1/chat/completions): um formato só para o bot (n8n) e o painel ──
export const MODELO_PADRAO = 'gpt-6-luna';

// A resposta vem sempre em JSON fechado (schema estrito: todo campo obrigatório, sem campo extra).
// reasoning_effort 'none' por padrão: o raciocínio atrasa e conta no max_completion_tokens. Sem
// temperature/top_p. store false: a conversa não fica guardada na conta da OpenAI.
export function pedidoIA({ modelo, sistema, usuario, nome, schema, max, esforco = 'none' }) {
  return {
    model: modelo || MODELO_PADRAO,
    messages: [{ role: 'developer', content: sistema }, { role: 'user', content: usuario }],
    max_completion_tokens: max,
    reasoning_effort: esforco,
    response_format: { type: 'json_schema', json_schema: { name: nome, strict: true, schema } },
    store: false,
  };
}

// Resposta -> objeto do JSON, ou null (erro da API, recusa, cortada no limite, filtrada, JSON quebrado).
export function lerIA(resp) {
  const c = resp?.choices?.[0];
  if (c?.finish_reason !== 'stop' || c.message?.refusal) return null;
  try {
    return JSON.parse(c.message.content);
  } catch {
    return null;
  }
}

const SCHEMA_EXTRATOR = {
  type: 'object', additionalProperties: false,
  required: ['intencao', 'evento_id', 'quantidade', 'nome', 'cpf', 'email', 'confianca'],
  properties: {
    intencao: { type: 'string', enum: INTENCOES },
    evento_id: { type: ['integer', 'null'] }, quantidade: { type: ['integer', 'null'] },
    nome: { type: ['string', 'null'] }, cpf: { type: ['string', 'null'] }, email: { type: ['string', 'null'] },
    confianca: { type: 'number' },
  },
};

// Classificação de mensagem ambígua. `prompt` vem de prompts/extrator.md.
export function pedidoLLM({ prompt, modelo, texto, estado, eventos }) {
  const lista = eventos.map((e) => `${e.id}: ${e.nome}`).join('\n') || '(nenhum)';
  return pedidoIA({ modelo, sistema: prompt, usuario: `Estado: ${estado}\nEventos ativos:\n${lista}\n\nMensagem: ${texto}`, nome: 'classificacao', schema: SCHEMA_EXTRATOR, max: 300 });
}

// Lê a resposta do LLM e devolve um objeto seguro (valores fora do contrato viram null).
export function lerRespostaLLM(resp, eventos = []) {
  const json = lerIA(resp);
  if (!json) return { intencao: 'outro', evento_id: null, quantidade: null, nome: null, cpf: null, email: null, confianca: 0 };
  const ids = new Set(eventos.map((e) => Number(e.id)));
  const q = Number(json.quantidade);
  return {
    intencao: INTENCOES.includes(json.intencao) ? json.intencao : 'outro',
    evento_id: ids.has(Number(json.evento_id)) ? Number(json.evento_id) : null,
    quantidade: Number.isInteger(q) && q > 0 ? q : null,
    nome: typeof json.nome === 'string' && json.nome.trim() ? json.nome.trim() : null,
    cpf: typeof json.cpf === 'string' ? json.cpf : null,
    email: typeof json.email === 'string' ? json.email : null,
    confianca: Math.max(0, Math.min(1, Number(json.confianca) || 0)),
  };
}
