// Conversa humanizada: a IA reescreve as falas do bot com o jeito da atendente, sem mudar o que é dito.
// O código decide o quê (estados.js); a IA decide o como; aqui o pedido é montado e a resposta conferida.
// Bloco que não passa na conferência sai com o texto padrão, então o pior caso é o bot de antes.

import { mascararCpfsNoTexto } from './cpf.js';
import { normalizar, pedidoIA, lerIA } from './extrator.js';

export const ATENDENTE_PADRAO = 'Bia';
const MAX_BALOES = 3;
const FUSO = 'America/Bahia';

// Mensagens do core -> plano: blocos reescrevíveis (falas seguidas) e mensagens fixas, que saem como estão
// (chave Pix, link, aviso de assistente virtual: m.fixa traz o rótulo).
export function planoRedacao(mensagens) {
  const plano = [];
  let bloco = null;
  let n = 0;
  for (const m of mensagens ?? []) {
    if (m.tipo === 'texto' && !m.fixa && String(m.texto ?? '').trim()) {
      if (!bloco) plano.push((bloco = { id: ++n, originais: [] }));
      bloco.originais.push(m);
    } else {
      bloco = null;
      plano.push({ fixa: m });
    }
  }
  return plano;
}

// Texto que sai para a IA: CPF, e-mail e telefone mascarados (LGPD: dado pessoal não passa pelo LLM).
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const limpar = (t) => mascararCpfsNoTexto(String(t ?? '').replace(EMAIL, '[e-mail]').replace(/\b\d{10,13}\b/g, '[telefone]')).trim().slice(0, 300);
const PEDE_DADOS = /\bCPF\b|nome completo|e-?mail/i;
const QUEM = { in: 'Cliente', out: 'Você', humano: 'Equipe (pessoa)' };

// Histórico (mais antigo primeiro) -> linhas para a IA. A resposta do cliente a um pedido de dados
// (nome, CPF, e-mail) nunca vai: nome não dá para mascarar.
export function historicoParaIA(historico, limite = 10) {
  const linhas = [];
  let ultimaFala = '';
  for (const h of historico ?? []) {
    const t = String(h.texto ?? '').trim();
    if (!t) continue;
    if (h.direcao === 'in' && PEDE_DADOS.test(ultimaFala)) continue;
    if (h.direcao !== 'in') ultimaFala = t;
    linhas.push(`${QUEM[h.direcao] ?? 'Cliente'}: ${limpar(t)}`);
  }
  return linhas.slice(-limite);
}

// Humaniza quando está ligado, há fala para reescrever e o cliente não está mandando os dados do pedido.
export function deveRedigir(ctx, mensagens) {
  if (String(ctx?.config?.humanizar ?? 'true') === 'false') return false;
  if ((ctx?.conversa?.estado ?? 'inicio') === 'coletando_dados') return false;
  return planoRedacao(mensagens).some((p) => p.id);
}

// Estilo "amiga" (prompts/redator-amiga.md): balões curtos, quase sem emoji, "kkkk" quando o cliente brinca.
// Config estilo_amiga: vazio = desligado; "todos" = todo mundo; números = só esses contatos (teste).
export function estiloAmiga(cfg = {}, contato = '') {
  const v = String(cfg.estilo_amiga ?? '').trim().toLowerCase();
  if (!v) return false;
  if (v === 'todos') return true;
  const fim = (n) => String(n).replace(/\D/g, '').slice(-8);
  return v.split(/[,;\s]+/).some((n) => fim(n).length === 8 && fim(n) === fim(contato));
}

// Risada não combina com dinheiro: sai do balão que fala de preço, Pix ou link, mesmo que a IA ponha.
const SERIO = /R\$|\bpix\b|https?:/i;
export const semRisadaNoPreco = (t) => {
  if (!SERIO.test(t)) return t;
  return t.replace(/[ \t]*\bk{3,}\b[,!]?/gi, '').trim() || t;
};

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['blocos'],
  properties: {
    blocos: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['id', 'mensagens'],
      properties: { id: { type: 'integer' }, mensagens: { type: 'array', items: { type: 'string' } } },
    } },
  },
};

const quando = (iso) => new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso ?? Date.now()));

// Corpo do pedido à OpenAI. O sistema (persona + regras) é fixo por instalação e vai primeiro: a OpenAI
// reaproveita o prefixo em cache sozinha; o que muda a cada mensagem vai no usuário.
export function pedidoRedacao({ ctx, mensagens, prompt, modelo }) {
  const atendente = String(ctx.config?.atendente_nome ?? '').trim() || ATENDENTE_PADRAO;
  const historico = historicoParaIA(ctx.historico);
  const atual = [ctx.midia ? `[mandou ${ctx.midia.tipo}]` : '', limpar(ctx.texto)].filter(Boolean).join(' ');
  const rascunhos = planoRedacao(mensagens).map((p) => (p.id
    ? `[bloco ${p.id}]\n${p.originais.map((m) => m.texto).join('\n')}`
    : `[mensagem fixa: ${typeof p.fixa.fixa === 'string' ? p.fixa.fixa : p.fixa.tipo} — vai sozinha aqui]`)).join('\n\n');
  const texto = [
    `Agora: ${quando(ctx.agora)} (horário de Salvador)`,
    `Canal: ${ctx.canal === 'instagram' ? 'Instagram' : 'WhatsApp'}`,
    `Nome do perfil do cliente: ${String(ctx.nome ?? '').trim() || '(sem nome)'}`,
    `Primeiro contato: ${historico.length ? 'não' : 'sim'}`,
    '',
    'Conversa até aqui (mais antiga primeiro):',
    historico.length ? historico.join('\n') : '(nenhuma)',
    '',
    'O cliente acabou de mandar:',
    atual || '(nada)',
    '',
    'Rascunhos:',
    rascunhos,
  ].join('\n');
  return pedidoIA({ modelo, sistema: String(prompt).replaceAll('{atendente}', atendente), usuario: texto, nome: 'respostas', schema: SCHEMA, max: 1024 });
}

// Resposta da API -> Map(id do bloco -> balões) ou null (erro, recusa, cortada no limite, fora do formato).
export function lerRedacao(resp) {
  const j = lerIA(resp);
  if (!Array.isArray(j?.blocos)) return null;
  return new Map(j.blocos.map((b) => [Number(b?.id), (b?.mensagens ?? []).map((t) => String(t).trim()).filter(Boolean)]));
}

const URL = /https?:\/\/[^\s)]+/g;
const urls = (t) => new Set((t.match(URL) ?? []).map((u) => u.replace(/[.,;:!?]+$/, '')));
const DINHEIRO = /R\$\s?\d[\d.,]*\d/g;
const compacto = (s) => s.replace(/\s+/g, '');
const SE_DIZ_HUMANA = /\b(eu )?sou (uma? )?(pessoa|humana|humano|gente de verdade)\b|\bnao sou (uma? )?(robo|bot|ia|maquina|assistente virtual|inteligencia artificial)\b/;

const CHAMA_ALGUEM = /\bcham(o|ei|ar|ando|amos|ado)\b.{0,30}\b(equipe|atendente|alguem|pessoa)\b/;

// Confere um bloco reescrito contra o rascunho. Devolve o motivo da recusa ou null (aprovado).
export function conferir(original, baloes) {
  if (!Array.isArray(baloes) || !baloes.length || baloes.length > MAX_BALOES) return 'quantidade de balões';
  if (baloes.some((b) => !b || b.length > 700)) return 'balão vazio ou longo demais';
  const texto = baloes.join('\n');
  if (texto.length > Math.max(500, original.length * 2.2)) return 'longo demais';
  if (/\{\w+\}/.test(texto)) return 'variável sem trocar';
  if (/\bsetor(es)?\b/i.test(texto) && !/\bsetor(es)?\b/i.test(original)) return 'falou "setor"';
  if (SE_DIZ_HUMANA.test(normalizar(texto))) return 'disse que é humana';
  // Números: nenhum novo, e cada um pelo menos tantas vezes quanto no rascunho (o "2" de "2º lote" não
  // pode sumir só porque a lista também tem uma opção 2).
  const antes = original.match(/\d+/g) ?? [];
  const depois = texto.match(/\d+/g) ?? [];
  const novo = depois.find((d) => !antes.includes(d));
  if (novo) return `número que não estava no rascunho: ${novo}`;
  const vezes = (lista, d) => lista.filter((x) => x === d).length;
  const sumiu = antes.find((d) => vezes(depois, d) < vezes(antes, d));
  if (sumiu) return `sumiu o número ${sumiu}`;
  if (/sem taxa/i.test(original) && !/sem taxa/i.test(texto)) return 'sumiu o "sem taxa"';
  // Valores em dinheiro e links no mesmo formato.
  const tc = compacto(texto);
  const valor = (original.match(DINHEIRO) ?? []).map(compacto).find((v) => !tc.includes(v));
  if (valor) return `valor fora do formato: ${valor}`;
  const ua = urls(original);
  const ud = urls(texto);
  if ([...ud].some((u) => !ua.has(u)) || [...ua].some((u) => !ud.has(u))) return 'link diferente';
  // Listas de opções continuam numeradas, para o cliente responder com o número.
  const opcao = [...original.matchAll(/^(\d+) - /gm)].map((m) => m[1]).find((n) => !new RegExp(`^\\s*${n}\\s*[-–).]`, 'm').test(texto));
  if (opcao) return `faltou a opção ${opcao} da lista`;
  // Conversa não tem menu: lista numerada só quando o rascunho traz. E preço não troca de lugar com o do lado.
  if (!/^\s*\d+\s*[-–).]\s/m.test(original) && /^\s*\d+\s*[-–).]\s/m.test(texto)) return 'virou menu numerado';
  const precos = (s) => (s.match(DINHEIRO) ?? []).map(compacto);
  if (new Set(precos(original)).size > 1 && precos(original).join() !== precos(texto).join()) return 'preços fora de ordem';
  if (/n[ãa]o caiu/i.test(original) && !/n[ãa]o (caiu|entrou|chegou|apareceu)/i.test(texto)) return 'não disse que o pagamento ainda não caiu';
  // Fala sem número também pode mudar de assunto: a pergunta não some e ninguém é "chamado" do nada.
  if (original.includes('?') && !texto.includes('?')) return 'sumiu a pergunta';
  if (CHAMA_ALGUEM.test(normalizar(texto)) && !CHAMA_ALGUEM.test(normalizar(original))) return 'inventou que chamou alguém';
  return null;
}

// Monta as mensagens finais: blocos aprovados reescritos, os demais com o texto padrão, fixas no lugar.
export function aplicarRedacao(mensagens, resp) {
  const novos = lerRedacao(resp);
  const saida = [];
  const problemas = [];
  for (const p of planoRedacao(mensagens)) {
    if (!p.id) { saida.push(p.fixa); continue; }
    const original = p.originais.map((m) => m.texto).join('\n');
    let baloes = novos?.get(p.id);
    // Um balão a mais não joga a fala fora: o que passou do limite vai junto no último.
    if (baloes?.length > MAX_BALOES) baloes = [...baloes.slice(0, MAX_BALOES - 1), baloes.slice(MAX_BALOES - 1).join('\n')];
    const erro = baloes ? conferir(original, baloes) : novos ? 'bloco sem resposta' : 'IA sem resposta válida';
    if (erro) {
      problemas.push(`bloco ${p.id}: ${erro}`);
      saida.push(...p.originais);
    } else saida.push(...baloes.map((t) => ({ tipo: 'texto', texto: semRisadaNoPreco(t) })));
  }
  return { mensagens: saida, problemas };
}
