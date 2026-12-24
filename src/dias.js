// Dia e tipo de ingresso no jeito que o cliente fala ("dia 30", "29 masculino", "arena meia").
// As opções à venda (eventos.setores) trazem o dia no nome: "30/12 Open Bar", "Quinta 04/02 Feminino".

import { setoresAVenda, formatarPreco, juntar, nomeFalado } from './templates.js';
import { normalizar } from './extrator.js';

const MESES_DIA = { janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };

// "tem dia 30?", "30/12", "30 de dezembro" -> {dia, mes|null}
export function diaPedido(texto) {
  const n = normalizar(texto);
  const m = n.match(/\bdia (\d{1,2})(?:\/(\d{1,2}))?\b/) ?? n.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  const ext = n.match(new RegExp(`\\b(\\d{1,2}) de (${Object.keys(MESES_DIA).join('|')})\\b`));
  const d = ext ? { dia: Number(ext[1]), mes: MESES_DIA[ext[2]] } : m && { dia: Number(m[1]), mes: m[2] ? Number(m[2]) : null };
  return d && d.dia >= 1 && d.dia <= 31 ? d : null;
}

// Dia de uma opção; pacote com mais de uma data no nome não é de um dia só.
export function dataDaOpcao(nome) {
  const m = [...String(nome).matchAll(/(\d{1,2})\/(\d{1,2})/g)];
  return m.length === 1 ? { dia: Number(m[0][1]), mes: Number(m[0][2]) } : null;
}
const mesmoDia = (a, b) => a.dia === b.dia && (!a.mes || !b.mes || a.mes === b.mes);
const diaDoEvento = (e) => {
  const [dia, mes] = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Bahia', day: '2-digit', month: '2-digit' }).format(new Date(e.data_evento)).split('/').map(Number);
  return { dia, mes };
};
export const temOpcaoPorDia = (e, agora) => setoresAVenda(e, agora).some((s) => dataDaOpcao(s.nome));

// Opções à venda de um evento naquele dia. Evento sem dia nas opções vale pela data dele.
export function opcoesDoDia(e, pedido, agora) {
  const s = setoresAVenda(e, agora);
  if (temOpcaoPorDia(e, agora)) return s.filter((x) => dataDaOpcao(x.nome) && mesmoDia(pedido, dataDaOpcao(x.nome)));
  return e.data_evento && mesmoDia(pedido, diaDoEvento(e)) ? s : [];
}

// Lista para o cliente. Muitos dias com vários tipos cada: pergunta o dia primeiro, em vez de despejar tudo.
export function menuDeOpcoes(opcoes) {
  const rotulo = (x) => (dataDaOpcao(x.nome) ? x.nome.match(/^.*?\d{1,2}\/\d{1,2}/)[0].trim() : x.nome);
  const grupos = new Map();
  for (const x of opcoes) grupos.set(rotulo(x), [...(grupos.get(rotulo(x)) ?? []), x]);
  const porDia = opcoes.length > 5 && grupos.size >= 3 && grupos.size < opcoes.length;
  const itens = porDia ? [...grupos].map(([nome, xs]) => ({ nome, xs })) : opcoes.map((x) => ({ nome: x.nome, xs: [x] }));
  return {
    porDia,
    itens: itens.map((it) => ({ nome: it.nome, preco: Math.min(...it.xs.map((x) => x.preco)) })),
    ids: itens.map((it) => it.xs.map((x) => x.i)),
    lista: itens.map((it, n) => `${n + 1} - ${it.nome} — ${it.xs.length > 1 ? 'a partir de ' : ''}${formatarPreco(Math.min(...it.xs.map((x) => x.preco)))}`).join('\n'),
  };
}

// Como se fala, sem menu numerado: "Feminino por R$ 1 e Masculino por R$ 2". Lista comprida vai uma por linha.
const semDia = (nome) => (dataDaOpcao(nome) ? nome.replace(/^.*?\d{1,2}\/\d{1,2}\s*/, '') || nome : nome);
export function opcoesFaladas(menu) {
  const { itens, porDia } = menu;
  const dias = new Set(itens.map((it) => JSON.stringify(dataDaOpcao(it.nome))));
  const umDia = !porDia && dias.size === 1 ? dataDaOpcao(itens[0].nome) : null;
  const linhas = itens.map((it) => ({ nome: umDia ? semDia(it.nome) : it.nome, preco: formatarPreco(it.preco) }));
  return {
    umDia,
    dias: juntar(itens.map((it) => it.nome)),
    preco_min: formatarPreco(Math.min(...itens.map((it) => it.preco))),
    texto: linhas.length <= 3 ? juntar(linhas.map((l) => `${l.nome} por ${l.preco}`)) : `\n${linhas.map((l) => `${l.nome}: ${l.preco}`).join('\n')}`,
  };
}
// "26/12 Masculino" -> "Masculino do dia 26"
export function opcaoFaladaNome(nome) {
  const dt = dataDaOpcao(nome);
  return dt && semDia(nome) !== nome ? `${semDia(nome)} do dia ${dt.dia}` : nome;
}

// Festas à venda, por mês quando são muitas. Com vários dias, a data é a do primeiro.
const NOMES_MES = Object.keys(MESES_DIA);
export function eventosFalados(eventos, agora) {
  const dd = (x) => String(x).padStart(2, '0');
  const itens = eventos.map((e) => {
    const ds = setoresAVenda(e, agora).map((s) => dataDaOpcao(s.nome)).filter(Boolean);
    const varios = new Set(ds.map((x) => `${x.dia}/${x.mes}`)).size > 1;
    const dt = e.data_evento ? diaDoEvento(e) : null;
    return { mes: dt?.mes, texto: nomeFalado(e.nome) + (dt ? ` (${varios ? 'começa ' : ''}${dd(dt.dia)}/${dd(dt.mes)})` : '') };
  });
  if (itens.length <= 3) return juntar(itens.map((i) => i.texto));
  const meses = [...new Set(itens.map((i) => i.mes))];
  return meses.map((m) => `\n${m ? `Em ${NOMES_MES[m - 1].replace('marco', 'março')}: ` : ''}${juntar(itens.filter((i) => i.mes === m).map((i) => i.texto))}`).join('');
}

const SINONIMOS = { homem: 'masculino', homens: 'masculino', mulher: 'feminino', mulheres: 'feminino' };
const NAO_ESCOLHEM = new Set(['dia', 'que', 'pra', 'para', 'com', 'uma', 'dos', 'das', 'por', 'sem', 'tem', 'quero', 'ingresso', 'ingressos']);

// Palavras do cliente que aparecem no nome das opções: devolve as que mais combinam, ou null.
export function opcoesPorTexto(opcoes, texto, nomeEvento = '') {
  const palavras = (s) => normalizar(s).split(/[^a-z]+/).filter(Boolean);
  const doEvento = new Set(palavras(nomeEvento));
  const ditas = palavras(texto).map((p) => SINONIMOS[p] ?? p).filter((p) => p.length >= 3 && !NAO_ESCOLHEM.has(p) && !doEvento.has(p));
  const nota = (x) => { const ps = palavras(x.nome); return ditas.filter((d) => ps.some((p) => p.startsWith(d))).length; };
  const max = Math.max(0, ...opcoes.map(nota));
  return max ? opcoes.filter((x) => nota(x) === max) : null;
}

// Opção mais barata que ainda serve: mesmo gênero e, se ele não escolheu meia, sem empurrar meia.
export function maisEmConta(opcoes, atual) {
  const genero = (nome) => normalizar(nome).match(/\b(masculino|feminino)\b/)?.[1] ?? '';
  const meia = (nome) => /\b(meia|casadinha)\b/.test(normalizar(nome));
  const x = opcoes.filter((o) => o.preco < atual.preco && genero(o.nome) === genero(atual.nome) && (!meia(o.nome) || meia(atual.nome))).sort((a, b) => a.preco - b.preco)[0];
  if (!x) return null;
  const [a, b] = [dataDaOpcao(x.nome), dataDaOpcao(atual.nome)];
  return { ...x, outroDia: !!(a && b && !mesmoDia(a, b)) };
}
