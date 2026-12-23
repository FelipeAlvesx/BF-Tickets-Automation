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
  ('escolher_pagamento_parcelado', 'Fechado: {quantidade}x {evento} = {total}.
Como prefere pagar?

1 - No link da {ticketeira} (cartão)
2 - No Pix
3 - Parcelado em até 12x no cartão, pelo nosso link de pagamento (sem a taxa da {ticketeira}; os juros do parcelamento ficam por sua conta)'),
  ('cartao_gerando', 'Show! Tô gerando seu link de pagamento de {total}, chega aqui em instantes 💳'),
  ('cartao_link', 'Prontinho! Aqui seu link pra pagar {total} no cartão, em até 12x 👇
É o link oficial da InfinitePay, em nome de Guilherme Santos Seixas, um dos donos da BF Tickets 🔒
Assim que o pagamento cair eu te aviso por aqui 😉'),
  ('lembrar_cartao', 'Seu link de pagamento tá aqui em cima 👆 Assim que o pagamento cair eu te aviso na hora 😉'),
  ('cartao_link_erro', 'Tive um probleminha pra gerar seu link 😕 Já chamei o pessoal aqui, te mandam rapidinho!'),
  ('cartao_confirmado', 'Pagamento no cartão recebido, valeu! ✅
Pra emitir seu ingresso, me manda numa mensagem só:

• Nome completo
• CPF
• E-mail da sua conta na {ticketeira}{item_telefone}

⚠️ O ingresso chega pela {ticketeira}, então usa o mesmo e-mail da sua conta lá, tá?'),
  ('enviar_link', 'Show! Aqui o link oficial pra você garantir o seu 👇'),
  ('link_pix_sem_taxa', 'E se preferir, esse é o link do avulso no Pix, sem taxa 💸👇'),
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
  ('pix_instrucao_auto', 'Tá no nome de {pix_titular} ({pix_banco}).
⚠️ Faz o Pix de exatamente {total_pix} que eu confirmo aqui sozinha assim que cair 😉'),
  ('lembrar_pix_auto', 'Tô de olho aqui: assim que o Pix de {total_pix} cair eu te aviso na hora 😉 Se já pagou e não confirmou em alguns minutos, me manda o comprovante.'),
  ('pix_valor_diferente', 'Opa, caiu um Pix de {valor} aqui, mas o seu pedido é de {total} 🤔
Confere o valor, por favor? Se já pagou o valor certo, me manda o comprovante que a equipe confere rapidinho.'),
  ('pix_confirmado', 'Pix recebido, valeu! ✅
Pra emitir seu ingresso, me manda numa mensagem só:

• Nome completo
• CPF
• E-mail da sua conta na {ticketeira}{item_telefone}

⚠️ O ingresso chega pela {ticketeira}, então usa o mesmo e-mail da sua conta lá, tá?'),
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
  ('venda_setor', 'Qual o tipo do ingresso (pista, camarote, meia...)?'),
  ('venda_valor', 'E quanto você quer em cada um?'),
  ('venda_registrada', 'Anotado! Alguém da equipe vai te responder por aqui rapidinho 😉'),
  ('info_evento', '{nome}
📅 {data}
📍 {local}
💰 {preco}{extras}
🔗 {link}'),
  ('escolher_setor', '{evento}{lote}: qual desses você quer?

{lista_setores}'),
  ('escolher_dia', '{evento}{lote}: qual dia você quer ir?

{lista_setores}'),
  ('sem_dia', 'Dia {dia} eu não tenho ingresso pro {evento}.{outras}
No {evento} eu tenho esses:

{lista_setores}

Qual você prefere?'),
  ('dia_unico', 'O {evento} é só {data}, dia {dia} não tem.{outras}'),
  ('eventos_do_dia', 'Dia {dia} eu tenho essas:

{lista_eventos}

Qual você quer?'),
  ('sem_evento_dia', 'Dia {dia} eu não tenho festa à venda.'),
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
  ('opiniao_festa', 'Melhor que a minha opinião é a de quem já foi 👀
No nosso site tem tudo, com as notas de quem foi nas festas: https://valeorole.com.br'),
  ('vendas_caro', 'Te entendo.{opcoes}'),
  ('vendas_pechincha', 'Desconto por conta própria eu não consigo dar, mas já passei seu pedido pra equipe ver.{opcoes}'),
  ('vendas_pensar', 'Tranquilo, sem pressa. Só lembrando que o ingresso só fica garantido depois do pagamento.
O que tá pesando mais pra você: o valor, a data ou ter companhia?'),
  ('vendas_confianca', 'Tá certo em perguntar. A BF Tickets é de Salvador e o ingresso chega pela {ticketeira}, direto pra você.
Se ficar mais tranquilo, dá pra pagar pelo link oficial da {ticketeira}.
E no nosso site tem as notas de quem já foi nas festas: https://valeorole.com.br'),
  ('retomar_cliente', 'Oii, tudo bem?
Conseguiu decidir sobre o {evento}?
Se ainda quiser, já adianto o seu por aqui'),
  ('recusou', 'Tranquilo, sem problema. Se mudar de ideia é só me chamar.'),
  ('retomar_setor', 'Qual desses você quer?'),
  ('retomar_qtd', 'Quantos ingressos você quer?'),
  ('retomar_pagamento', 'Quer fechar no Pix ou no link (cartão)?'),
  ('retomar_pagamento_parcelado', 'Quer fechar no Pix, no link (cartão) ou parcelado?'),
  ('puxar_compra', 'Quer garantir o seu pro {evento}?'),
  ('de_nada', 'Imagina! Qualquer coisa é só chamar 😉'),
  ('admin_comprovante', '🧾 Comprovante recebido — pedido #{pedido_id}
{canal} · {contato}
{quantidade}x {evento} = {total}

Ainda faltam os dados do cliente. O aviso pra aprovar chega em seguida.'),
  ('admin_cartao_confirmado', '💳 Cartão confirmado sozinho (InfinitePay) — pedido #{pedido_id}
{canal} · {contato}
{quantidade}x {evento} = {total} ({parcelas}x; cliente pagou {valor_pago} com juros)

Ainda faltam os dados do cliente. O aviso pra aprovar chega em seguida.'),
  ('admin_cartao_erro', '⚠️ Não consegui gerar o link da InfinitePay do pedido #{pedido_id} ({canal} · {contato}, {total}).
Motivo: {motivo}
Manda o link na mão pra ele.'),
  ('admin_cartao_valor_diferente', '⚠️ A InfinitePay diz que o pedido #{pedido_id} foi pago, mas a cobrança foi de {valor} e o pedido é de {total}. O pedido NÃO foi confirmado: confere no app.'),
  ('admin_pix_confirmado', '💸 Pix confirmado sozinho (Mercado Pago) — pedido #{pedido_id}
{canal} · {contato}
{quantidade}x {evento} = {total}

Ainda faltam os dados do cliente. O aviso pra aprovar chega em seguida.'),
  ('admin_pix_sem_pedido', '💸 Caiu um Pix de {valor} no Mercado Pago que não bate com nenhum pedido esperando. Confere no app e, se for de um cliente, aprova na mão.'),
  ('admin_pix_valor_diferente', '⚠️ Caiu um Pix de {valor} no Mercado Pago, mas o pedido #{pedido_id} esperando é de {total}.
{canal} · {contato}
Avisei o cliente pra conferir o valor. O pedido NÃO foi confirmado.'),
  ('admin_validar', '✅ Pedido #{pedido_id} pronto pra validar
{quantidade}x {evento} = {total}
Ticketeira: {ticketeira_admin}
{nome_cliente_completo} · CPF {cpf_mascarado}
{email} · {telefone}

/aprovar {pedido_id}
/recusar {pedido_id} motivo'),
  ('admin_humano', '🙋 {canal} · {contato} ({nome}) pediu atendente. Bot pausado nesse chat.'),
  ('admin_pechincha', '🔥 Cliente quente pedindo desconto
{canal} · {contato} ({nome})
{evento}
"{fala}"

Não prometi nada. Se quiser fechar, responde direto no chat dele.'),
  ('admin_vai_pensar', '🤔 Cliente ficou de pensar
{canal} · {contato} ({nome})
{evento}
"{fala}"

Vale chamar ele depois.'),
  ('admin_venda', '💸 Oferta de venda #{oferta_id}
{canal} · {contato} ({nome})
Evento: {evento_texto}
Qtd: {quantidade} · Tipo: {setor} · Valor: {valor}'),
  ('admin_story', '📲 Hora do story! Arte acima, legenda e link abaixo:')
on conflict (chave) do nothing;
