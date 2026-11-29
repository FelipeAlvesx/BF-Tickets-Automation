# Subir o bot do zero (≈ 30 min)

## O que você precisa

- **Docker Desktop** (Mac/Windows) ou Docker Engine (Linux), aberto e rodando, com pelo menos **4 GB de memória**
  (Docker Desktop → Settings → Resources).
- **Node.js 20 ou mais novo**, para `make build` e `make simular`.
- Um **celular com um número só para o bot**, com WhatsApp (de preferência o Business) já ativado.
- Uma **chave de API da OpenAI** (https://platform.openai.com/api-keys) com **crédito** na conta (https://platform.openai.com/settings/organization/billing/overview; a API é paga à parte do ChatGPT). Ela entende mensagens ambíguas, escreve as respostas humanizadas e o texto da agenda; com o `gpt-6-luna` são centavos por milhares de mensagens.
- O **número do dono (admin)**, que recebe os comprovantes e manda os comandos.

## 1. Configurar (2 min)

```bash
make env
```

O comando cria o `.env` com senhas aleatórias. Abra o arquivo e preencha:

| Variável | O que pôr |
|---|---|
| `ADMIN_NUMERO` | WhatsApp do dono com 55 + DDD, só números. Ex.: `5571999998888` |
| `OPENAI_API_KEY` | Sua chave da OpenAI |
| `OPENAI_MODEL` | Já vem `gpt-6-luna`. `gpt-6.1-terra` escreve melhor e custa cerca de 10x mais |
| `PAINEL_USUARIO` / `PAINEL_SENHA` | O login do painel (a senha já vem gerada; troque se quiser) |
| `MANYCHAT_*` | Só se for usar o Instagram (ver `manychat/SETUP.md`) |

## 2. Subir tudo (5–10 min na primeira vez)

```bash
make up
```

O comando baixa as imagens, cria o banco com os dados de exemplo e espera todos os containers ficarem **healthy**.

Depois, importe os fluxos no n8n:

```bash
make import
```

E conecte a planilha (NocoDB) às tabelas do bot:

```bash
make nocodb
```

## 3. Conectar o WhatsApp (3 min)

1. Abra o painel em **http://localhost:5195**. O login é `PAINEL_USUARIO` / `PAINEL_SENHA` do `.env`.
2. Vá em **WhatsApp → Conectar**. Aparece um QR Code.
3. No celular do bot, abra **WhatsApp → Aparelhos conectados → Conectar aparelho** e aponte a câmera para o QR.
4. Em alguns segundos o painel mostra **Conectado**, com o número e o nome do perfil.

Sem o painel, rode `make instancia`: ele salva o QR em `qr.png`.

## 4. Grupo, Pix e conteúdo (5 min)

1. Adicione o número do bot ao grupo de WhatsApp (de preferência como admin).
2. No painel, vá em **WhatsApp → Escolher grupo → Usar**. Pelo terminal: `make grupos`, depois `make grupo JID=...`.
3. Em **Ajustes**, confira a chave Pix, o titular, o banco e o número do admin.
4. Cadastre os eventos reais em **Eventos** e desative ou apague os de exemplo.
5. Ajuste os horários e textos em **Agenda do grupo** e as falas do bot em **Textos do bot**.

## 5. Testar (5 min)

- De **outro** celular, mande "oi" para o número do bot. Ele responde com o menu.
- Do celular do **admin**, mande `/ajuda` para o bot.
- Sem celular nenhum, rode a simulação. Ela usa uma Evolution falsa e percorre o Pix completo, o link, o admin, o Instagram e a agenda.
  Enquanto ela roda, o n8n inteiro fala com a Evolution falsa: **só rode com ninguém usando o bot e nunca na VPS**
  (o script se recusa se houve conversa real nos últimos 15 min):

```bash
make simular
```

## Endereços

| O quê | Onde | Login |
|---|---|---|
| Painel do bot | http://localhost:5195 | `PAINEL_USUARIO` / `PAINEL_SENHA` |
| n8n (fluxos) | http://localhost:5679 | crie a conta de dono no primeiro acesso |
| NocoDB (planilha) | http://localhost:8096 | `NOCODB_ADMIN_EMAIL` / `NOCODB_ADMIN_PASSWORD` |
| Evolution (API) | http://localhost:8095 | header `apikey` = `EVOLUTION_API_KEY` |

## Eventos: setores, lotes, promoções e divulgação

No painel, em **Eventos**:

- **Setores** (opcional): Pista, VIP, Lounge… Com setor, o bot pergunta o setor antes da quantidade e o pedido guarda o setor.
- **Lotes**: um preço por setor em cada lote, com "vale até" opcional, "sem taxa" e "esgotado". O bot cobra sempre o primeiro lote que não esgotou nem venceu. Quando a produtora avisar que esgotou, segure **Esgotou o lote** no card: o próximo lote passa a valer e já abre a divulgação.
- **Promoções**: texto (o bot mostra para quem vai comprar) e, se quiser, desconto em % a partir de X ingressos. Com desconto, o total do Pix já sai com o desconto (no link vale o preço da ticketeira).
- **Divulgar no grupo**: escolha a foto (arte do evento, computador ou Drive), a IA escreve o texto com lote, promoção e atrações, você revisa e manda agora ou salva como linha da agenda. Na agenda, `{preco}`, `{lote}`, `{promo}` e `{atracoes}` sempre saem com o que está cadastrado no dia.

## Google Drive (fotos da produtora) — opcional, 15 min uma vez

Com isso, o botão **Do Drive** aparece nas fotos do painel. O dono entra com a conta Google da BF (a mesma com quem a produtora compartilha a pasta), escolhe a foto e o painel copia só aquela foto. Nenhuma senha ou token fica no servidor.

1. Em [console.cloud.google.com](https://console.cloud.google.com), logado na conta Google da BF, crie um projeto (ex.: `bf-painel`).
2. **APIs e serviços → Biblioteca**: ative **Google Picker API** e **Google Drive API**.
3. **Tela de consentimento OAuth** (Google Auth Platform): tipo **Externo**, nome `BF Painel`, seu e-mail de suporte. Em **Público-alvo**, deixe em **Teste** e adicione como usuário de teste a conta Google da BF (e de cada dono que for usar). O escopo usado é `drive.file`, que não precisa de verificação do Google.
4. **Credenciais → Criar credenciais → ID do cliente OAuth**, tipo **Aplicativo da Web**. Em **Origens JavaScript autorizadas**, adicione o endereço do painel: `https://painel.seudominio.com.br` e, para testar no computador, `http://localhost:5195` e `http://localhost:5196`. Copie o **ID do cliente**.
5. **Credenciais → Criar credenciais → Chave de API**. Restrinja a chave à **Google Picker API**. Se restringir por site, inclua o domínio do painel e `https://docs.google.com/*`.
6. **Página inicial do projeto (Painel)**: copie o **Número do projeto** (só dígitos; não é o "ID do projeto").
7. No `.env`:

```bash
GOOGLE_CLIENT_ID=123456789-xxxx.apps.googleusercontent.com
GOOGLE_API_KEY=AIza...
GOOGLE_APP_ID=123456789
```

8. Recrie o painel:

```bash
docker compose up -d --build painel
```

No dia a dia: cole no evento o link da pasta que a produtora compartilhou (**Pasta do Google Drive**); o seletor abre direto nela. O login do Google vale por cerca de 1 hora e é pedido de novo depois.

## Conversa humanizada

Em **Ajustes → Jeito de conversar**, a IA reescreve cada resposta do bot como uma atendente de Salvador (nome em **Nome da atendente**), lendo as últimas mensagens da conversa. O roteiro de venda continua o mesmo, e preços, totais, links e a chave Pix saem sempre exatamente do cadastro: se a IA mudar ou inventar um número, link ou opção, aquela parte sai com o texto padrão (**Textos do bot**). Se o cliente perguntar se é robô, ela diz que é a assistente virtual da BF e oferece alguém da equipe.

- Custo medido: menos de US$ 0,0002 por resposta com `gpt-6-luna`, e 1 a 3 s a mais.
- Desligada, o bot usa os textos padrão, como antes.
- Para ver o tom com a IA de verdade (precisa de `OPENAI_API_KEY` válida):

```bash
make simular F=humano
```

## Comandos do admin (pelo WhatsApp, para o número do bot)

`/pedidos` · `/aprovar 12` · `/recusar 12 valor diferente` · `/pausar 71999998888` · `/retomar 71999998888` · `/eventos` · `/ajuda`

## Dia a dia

```bash
make ps          # estado dos containers
make logs S=n8n  # logs de um serviço
make backup      # dump do banco em backups/
make test        # testes da lógica (node:test)
```

Para mudar a lógica (estados, textos padrão, comandos), edite os arquivos em `src/` e rode:

```bash
make test
```

```bash
make import
```

O `make import` regera os workflows e reimporta no n8n.

## Problemas comuns

- **O bot não responde:** veja se o painel mostra **WhatsApp conectado** e **Webhook ligado ao n8n**. Confira também se `make import` rodou e se o bot não está pausado para todos (Ajustes).
- **Responde "Não entendi" para tudo ou com texto sem graça:** a `OPENAI_API_KEY` está errada ou sem crédito. Depois de corrigir, rode `make up` e `make import`.
- **Parou de responder um cliente:** alguém respondeu pelo celular do bot e o chat ficou pausado (12 h por padrão). Devolva em **Conversas → Devolver ao bot** ou com `/retomar <tel>`.
- **Erros:** o admin recebe um alerta curto no WhatsApp. O detalhe fica em n8n → Executions.
