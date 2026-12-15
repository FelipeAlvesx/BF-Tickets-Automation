-- GERADO por scripts/build-workflows.mjs a partir de src/templates.js (TEXTOS_PADRAO).
-- Depois da primeira subida, edite os textos no NocoDB ou no painel.
insert into app.mensagens (chave, texto) values
  ('boas_vindas', 'Oi{nome_cliente}! Aqui é {atendente}, da BF Tickets 😊
Tá procurando ingresso pra algum evento ou quer vender o seu?'),
  ('escolher_evento', 'Massa! Pra qual evento?

{lista_eventos}

Pode mandar o número ou o nome.'),
  ('sem_eventos', 'No momento a gente não tem evento à venda por aqui 😕 Vou chamar alguém da equipe pra te ajudar, tá?'),
  ('pedir_qtd', '{evento} tá {preco} cada.
Quantos ingressos você quer?'),
  ('qtd_invalida', 'Me diz só a quantidade de ingressos, de 1 a {max} 😉'),
  ('escolher_pagamento', 'Fechado: {quantidade}x {evento} = {total}.
Como prefere pagar: no link (cartão) ou no Pix?'),
  ('enviar_link', 'Show! Aqui o link oficial pra você garantir o seu 👇'),
  ('link_fim', 'Qualquer dúvida é só chamar 😉'),
  ('resumo_pix', 'Fechou! Seu pedido:
🎟 {evento}
🔢 {quantidade} ingresso(s)
💰 Total: {total}

A chave Pix vai aqui embaixo 👇'),
  ('pix_instrucao', 'Tá no nome de {pix_titular} ({pix_banco}).
Assim que pagar, me manda o comprovante por aqui (foto ou print) 😉'),
  ('pix_titular', 'Tá no nome de {pix_titular} ({pix_banco}).'),
  ('lembrar_comprovante', 'Tô aguardando o comprovante do Pix (foto ou print) pra seguir com seu pedido 😉'),
  ('comprovante_recebido', 'Recebi o comprovante, valeu! ✅
Pra emitir seu ingresso, me manda numa mensagem só:

• Nome completo
• CPF
• E-mail da sua conta na {ticketeira}{item_telefone}

⚠️ O ingresso chega pela {ticketeira}, então usa o mesmo e-mail da sua conta lá, tá?'),
  ('dados_faltando', 'Quase lá! Só falta: {faltando}.'),
  ('cpf_invalido', 'Hmm, esse CPF não parece válido 🤔 Confere e me manda de novo?'),
  ('aguardando_validacao', 'Prontinho! Seu pedido tá em validação. Assim que a gente conferir o pagamento eu te aviso por aqui 😉'),
  ('ainda_validando', 'Seu pedido ainda tá em validação, já já te aviso! 🙏'),
  ('pedido_aprovado', 'Pagamento confirmado ✅ Seu pedido pro {evento} foi aprovado! O ingresso vai chegar pela {ticketeira} no e-mail que você informou.

Valeu por comprar com a BF Tickets! 🎟'),
  ('pedido_recusado', 'Poxa, não consegui validar seu pedido pro {evento}.{motivo}
Se precisar, é só me chamar.'),
  ('venda_evento', 'Massa! De qual evento é o ingresso que você quer vender?'),
  ('venda_qtd', 'Show! Quantos ingressos você tem?'),
  ('venda_setor', 'Qual o setor ou tipo (pista, camarote, meia...)?'),
  ('venda_valor', 'E quanto você quer em cada um?'),
  ('venda_registrada', 'Anotado! Alguém da equipe vai te responder por aqui rapidinho 😉'),
  ('info_evento', '{nome}
📅 {data}
📍 {local}
💰 {preco}{extras}
🔗 {link}'),
  ('escolher_setor', '{evento}{lote}: qual setor você prefere?

{lista_setores}

Pode mandar o número ou o nome.'),
  ('promo_evento', '🔥 {promo}'),
  ('esgotado', 'Poxa, os ingressos do {evento} esgotaram por aqui 😕'),
  ('lista_eventos', 'Ó os eventos com ingresso à venda:

{lista_eventos}'),
  ('nao_entendi', 'Hmm, não peguei muito bem 😅'),
  ('chamando_humano', 'Vou chamar alguém da equipe pra continuar com você, só um instante! 🙏'),
  ('cancelado', 'Beleza, cancelei. Se quiser recomeçar é só mandar um oi 😉'),
  ('midia_nao_suportada', 'Por aqui só consigo ler texto, foto ou PDF 🙈 Me manda por escrito?'),
  ('link_grupo', 'Entra no nosso grupo do WhatsApp! É lá que a gente solta as festas e as promoções primeiro 👇
{link_grupo}'),
  ('sou_assistente', 'Sou {atendente}, assistente virtual da BF Tickets 🤖 Te ajudo com ingressos por aqui, mas se preferir falar com alguém da equipe é só dizer!'),
  ('de_nada', 'Imagina! Qualquer coisa é só chamar 😉'),
  ('admin_comprovante', '🧾 Comprovante recebido — pedido #{pedido_id}
{canal} · {contato}
{quantidade}x {evento} = {total}

Ainda faltam os dados do cliente. O aviso pra aprovar chega em seguida.'),
  ('admin_validar', '✅ Pedido #{pedido_id} pronto pra validar
{quantidade}x {evento} = {total}
Ticketeira: {ticketeira_admin}
{nome_cliente_completo} · CPF {cpf_mascarado}
{email} · {telefone}

/aprovar {pedido_id}
/recusar {pedido_id} motivo'),
  ('admin_humano', '🙋 {canal} · {contato} ({nome}) pediu atendente. Bot pausado nesse chat.'),
  ('admin_venda', '💸 Oferta de venda #{oferta_id}
{canal} · {contato} ({nome})
Evento: {evento_texto}
Qtd: {quantidade} · Setor: {setor} · Valor: {valor}'),
  ('admin_story', '📲 Hora do story! Arte acima, legenda e link abaixo:')
on conflict (chave) do nothing;
