#!/bin/bash
# Vigia do robô: a cada 5 min (cron) confere WhatsApp, serviços, Instagram e o site do painel.
# Avisa no celular do Guilherme (app ntfy, canal em /root/.config/bf-ntfy) quando algo cai
# depois de 2 checagens seguidas (10 min), lembra a cada 3 h enquanto continuar caído e avisa quando volta.
# Nunca manda dado de cliente no aviso (o ntfy.sh é público para quem souber o canal).
# Teste: bash scripts/vigia.sh --teste
cd "$(dirname "$0")/.." || exit 1
DIR=backups/vigia
mkdir -p "$DIR"
TOPICO=$(cat /root/.config/bf-ntfy 2>/dev/null)
envv() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }

avisar() { # titulo, mensagem, prioridade
  [ -n "$TOPICO" ] || return 0
  python3 -c 'import json,sys; print(json.dumps({"topic":sys.argv[1],"title":sys.argv[2],"message":sys.argv[3],"priority":int(sys.argv[4]),"tags":["rotating_light"]}))' \
    "$TOPICO" "$1" "$2" "$3" | curl -s -m 15 -o /dev/null -H 'Content-Type: application/json' -d @- https://ntfy.sh
}

if [ "$1" = "--teste" ]; then
  avisar "Aviso BF Tickets" "Teste do vigia do robô: se chegou, os alertas de queda estão funcionando." 3
  echo "teste enviado"; exit 0
fi

# checar nome "mensagem quando cai" "mensagem quando volta" resultado(0=ok)
checar() {
  local nome=$1 caiu=$2 voltou=$3 ok=$4 f="$DIR/$1" falhas=0 avisado=0 ultimo=0 agora
  agora=$(date +%s)
  [ -f "$f" ] && read -r falhas avisado ultimo < "$f"
  if [ "$ok" = 0 ]; then
    [ "$avisado" = 1 ] && avisar "Voltou: BF Tickets" "$voltou" 3
    echo "0 0 0" > "$f"; return
  fi
  falhas=$((falhas + 1))
  if [ "$falhas" -ge 2 ] && { [ "$avisado" = 0 ] || [ $((agora - ultimo)) -ge 10800 ]; }; then
    local extra=""; [ "$avisado" = 1 ] && extra=" (continua)"
    avisar "Robô BF Tickets caiu$extra" "$caiu" 4
    avisado=1; ultimo=$agora
  fi
  echo "$falhas $avisado $ultimo" > "$f"
}

# 1. WhatsApp conectado na Evolution
K=$(envv EVOLUTION_API_KEY); P=$(envv EVOLUTION_PORT); P=${P:-8095}
ESTADO=$(curl -s -m 15 -H "apikey: $K" "http://127.0.0.1:$P/instance/connectionState/bftickets" | python3 -c 'import json,sys
try: print(json.load(sys.stdin)["instance"]["state"])
except Exception: print("sem-resposta")' 2>/dev/null)
[ "$ESTADO" = open ]; checar whatsapp \
  "WhatsApp do robô desconectado (estado: $ESTADO). O grupo e o atendimento pararam: veja no painel e leia o QR de novo." \
  "WhatsApp do robô conectado de novo." $?

# 2. Serviços do robô rodando
PARADOS=""
for s in postgres redis n8n evolution painel; do
  [ -n "$(docker compose ps -q --status running "$s" 2>/dev/null)" ] || PARADOS="$PARADOS $s"
done
[ -z "$PARADOS" ]; checar servicos \
  "Parte do robô parou:$PARADOS. Ele pode não responder ninguém. Chame o Claude." \
  "Todas as partes do robô estão rodando de novo." $?

# 3. Instagram (token da Meta válido)
G=$(envv GRAPH_URL); G=${G:-https://graph.facebook.com/v23.0}
IG=$(envv IG_USER_ID); TK=$(envv IG_ACCESS_TOKEN)
COD=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TK" "$G/$IG?fields=id")
[ "$COD" = 200 ]; checar instagram \
  "Instagram do robô sem acesso (Meta respondeu $COD). As DMs não estão sendo respondidas: provavelmente o token venceu. Chame o Claude." \
  "Instagram do robô respondendo de novo." $?

# 4. Mercado Pago (Pix automático): só confere se estiver ligado
if [ "$(docker compose exec -T postgres psql -U "$(envv POSTGRES_USER)" -d "$(envv POSTGRES_DB)" -Atc "select valor from app.config where chave='pix_auto'" 2>/dev/null)" = true ]; then
  COD=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $(envv MP_ACCESS_TOKEN)" https://api.mercadopago.com/users/me)
  [ "$COD" = 200 ]; checar mercadopago \
    "Pix automático sem acesso ao Mercado Pago (resposta $COD): os Pix não estão sendo confirmados sozinhos. Confira os comprovantes na mão e chame o Claude." \
    "Pix automático conectado ao Mercado Pago de novo." $?
fi

# 5. Site do painel no ar (Caddy + HTTPS)
COD=$(curl -s -m 20 -o /dev/null -w '%{http_code}' https://painel.192-102-141-32.sslip.io/privacidade)
[ "$COD" = 200 ]; checar site \
  "Painel/servidor fora do ar por fora (resposta $COD). Instagram e painel não funcionam. Chame o Claude." \
  "Painel no ar de novo." $?
