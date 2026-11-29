// Texto da agenda gerado pela IA a partir da arte. Funções puras; a chamada à API fica no server.mjs.
// Preço, link, data e local nunca saem da IA: ela escreve {preco}, {link}... e o envio preenche com o cadastro.

import { pedidoIA, lerIA } from '../../src/extrator.js';

export const PROMPT = `Você escreve o texto que acompanha uma arte no grupo de WhatsApp da BF Tickets, revenda de ingressos de shows e festas.

Leia a arte, se vier (atrações, nome do evento, lote, setor, novidades), e os dados do evento escolhido, e escreva a mensagem:
- Português do Brasil, tom de conversa, direto, como alguém da equipe postando no grupo.
- De 2 a 5 linhas curtas, no máximo 400 caracteres. Até 3 emojis.
- Comece pelo gancho: a atração ou a novidade (virada de lote, promoção, lote sem taxa, últimos ingressos, line-up).
- Negrito do WhatsApp com *um asterisco* só no que importa. Sem hashtags, sem títulos, sem aspas em volta do texto.
- Feche com uma chamada para garantir o ingresso.

Valores (regra rígida):
- Nunca escreva preço, link, data, local, lote, promoção ou atrações por extenso, nem copiando da arte. Use as variáveis, que o sistema troca pelos dados cadastrados: {nome}, {data}, {local}, {preco} (o preço cadastrado; se o evento tiver setor ou lote, vêm junto), {lote}, {promo}, {atracoes}, {link}.
- Nem todo evento tem setor: não fale em setor, pista, VIP ou em escolher lugar. Quando existe, {preco} já lista.
- Só use {lote}, {promo} e {atracoes} se o evento escolhido tiver esse dado.
- Com evento (evento_id diferente de 0): use as variáveis que fizerem sentido e termine com {link} sozinho na última linha.
- Sem evento (evento_id 0): não use variáveis; a chamada é para chamar a gente no privado.

evento_id: o id da lista "Eventos" que a arte divulga, só quando for claramente o mesmo evento; 0 se nenhum bater ou se tiver dúvida. Se vier "Evento já escolhido", devolva esse id.`;

const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Bahia' });

// imagem: URL https ou data:image/jpeg;base64,... (ou null: só o texto, com os dados do evento).
// dados: o que o evento escolhido tem cadastrado ({lote, promo, atracoes}), para a IA saber o que destacar.
// JSON fechado com os ids num enum: barato e sem id inventado.
export function pedidoLegenda({ modelo, imagem, eventos, eventoId = null, dados = null }) {
  const lista = eventos.map((e) => `${e.id}: ${e.nome} (${dia(e.data_evento)})`).join('\n') || '(nenhum)';
  const tem = dados && Object.entries(dados).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
  const escolhido = eventos.some((e) => e.id === eventoId) ? `\n\nEvento já escolhido: ${eventoId}${tem ? `\nDados do evento (só para saber o que destacar; escreva as variáveis):\n${tem}` : ''}` : '';
  return pedidoIA({
    modelo, sistema: PROMPT, nome: 'legenda', max: 2000, esforco: 'low',
    usuario: [...(imagem ? [{ type: 'image_url', image_url: { url: imagem } }] : []), { type: 'text', text: `Eventos:\n${lista}${escolhido}` }],
    schema: {
      type: 'object', additionalProperties: false, required: ['evento_id', 'texto'],
      properties: { evento_id: { type: 'integer', enum: [0, ...eventos.map((e) => e.id)] }, texto: { type: 'string' } },
    },
  });
}

const falha = (message) => Object.assign(new Error(message), { status: 502 });

export function lerLegenda(resp, eventos = []) {
  const c = resp?.choices?.[0];
  if (c?.message?.refusal || c?.finish_reason === 'content_filter') throw falha('A IA não quis escrever sobre essa imagem. Tente outra arte.');
  const j = lerIA(resp);
  if (!j) throw falha('A IA devolveu uma resposta incompleta. Tente de novo.');
  const texto = String(j.texto ?? '').trim();
  if (!texto) throw falha('A IA não devolveu texto. Tente de novo.');
  return { texto, evento_id: eventos.some((e) => e.id === j.evento_id) ? j.evento_id : null };
}
