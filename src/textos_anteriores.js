// Textos padrão de versões anteriores, só para a migração do painel: linha do banco que ainda está
// igual a um destes (o dono não mexeu) passa para o texto novo de TEXTOS_PADRAO.
export const TEXTOS_ANTERIORES = {
  "boas_vindas": [
    "Oi{nome_cliente}! Aqui é da BF Tickets 🎟\nComo posso ajudar?\n\n1 - Comprar ingresso\n2 - Vender meu ingresso\n3 - Ver eventos\n4 - Falar com atendente"
  ],
  "escolher_evento": [
    "Pra qual evento?\n\n{lista_eventos}\n\nResponde com o número."
  ],
  "sem_eventos": [
    "No momento não temos eventos à venda. Vou chamar alguém da equipe pra te ajudar."
  ],
  "pedir_qtd": [
    "{evento} — {preco} cada.\nQuantos ingressos você quer?"
  ],
  "qtd_invalida": [
    "Me manda só o número de ingressos (de 1 a {max})."
  ],
  "escolher_pagamento": [
    "Fechado: {quantidade}x {evento} = {total}.\nComo prefere pagar?\n\n1 - Link de compra (cartão)\n2 - Pix"
  ],
  "enviar_link": [
    "Aqui o link oficial pra garantir o seu:"
  ],
  "resumo_pix": [
    "Resumo do pedido:\n🎟 {evento}\n🔢 {quantidade} ingresso(s)\n💰 Total: {total}\n\nA chave Pix vem na próxima mensagem 👇"
  ],
  "pix_instrucao": [
    "Titular: {pix_titular} ({pix_banco}).\nDepois de pagar, manda aqui o comprovante (foto ou print)."
  ],
  "pix_titular": [
    "Titular: {pix_titular} ({pix_banco})."
  ],
  "lembrar_comprovante": [
    "Tô aguardando o comprovante do Pix (foto ou print) pra seguir com o pedido."
  ],
  "comprovante_recebido": [
    "Comprovante recebido ✅\nPra emitir o ingresso, me manda numa mensagem só:\n\n• Nome completo\n• CPF\n• E-mail da sua conta na {ticketeira}{item_telefone}\n\n⚠️ O ingresso é enviado pela {ticketeira}, então use o mesmo e-mail da sua conta lá."
  ],
  "dados_faltando": [
    "Quase lá! Ainda falta: {faltando}."
  ],
  "cpf_invalido": [
    "Esse CPF não parece válido. Confere e manda de novo?"
  ],
  "aguardando_validacao": [
    "Pronto! Seu pedido está em validação. Assim que conferirmos o pagamento eu te aviso por aqui."
  ],
  "ainda_validando": [
    "Seu pedido ainda está em validação. Já já te aviso!"
  ],
  "pedido_aprovado": [
    "Pagamento confirmado ✅ Seu pedido pra {evento} foi aprovado! O ingresso vai ser enviado pela {ticketeira} pro e-mail que você informou.\n\nObrigado pela preferência de escolher a BF Tickets! 🎟"
  ],
  "pedido_recusado": [
    "Não conseguimos validar o seu pedido pra {evento}.{motivo}\nSe precisar, é só chamar."
  ],
  "venda_qtd": [
    "Quantos ingressos?"
  ],
  "venda_setor": [
    "Qual o setor/tipo (pista, camarote, meia...)?"
  ],
  "venda_valor": [
    "Quanto você quer por cada um?"
  ],
  "venda_registrada": [
    "Anotado! Alguém da equipe vai te responder por aqui em breve."
  ],
  "info_evento": [
    "{nome}\n📅 {data}\n📍 {local}\n💰 {preco}\n🔗 {link}"
  ],
  "escolher_setor": [
    "{evento}{lote} — qual setor?\n\n{lista_setores}\n\nResponde com o número."
  ],
  "esgotado": [
    "Os ingressos do {evento} esgotaram por aqui 😕"
  ],
  "lista_eventos": [
    "Eventos com ingresso à venda:\n\n{lista_eventos}"
  ],
  "nao_entendi": [
    "Não entendi muito bem 😅"
  ],
  "chamando_humano": [
    "Vou chamar alguém da equipe pra continuar com você. Só um instante!"
  ],
  "cancelado": [
    "Beleza, cancelei. Se quiser recomeçar é só mandar um oi."
  ],
  "midia_nao_suportada": [
    "Por aqui só consigo ler texto, foto ou PDF. Pode escrever?"
  ]
};
