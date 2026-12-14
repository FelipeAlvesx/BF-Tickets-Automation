// Troca a arte de cada evento do painel pelos flyers da pasta pública do Drive "BF Tickets - Mídias".
// Uma subpasta por festa, com o mesmo nome do evento. Vários flyers: um por dia, em rodízio.
// "PROMO 19-12 ....jpg": vale de 3 dias antes até o dia 19/12; depois é ignorado.
// Pasta vazia: não mexe no evento. Rodar com --simular para só mostrar o que faria.
import fs from 'node:fs';

const PASTA = '1ZuQybebbjbJzQqjt8DdIaWtVhVUq2JXz';
const ESTADO = '/root/flyers-estado.json';
const simular = process.argv.includes('--simular');
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map(l => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map(m => [m[1], m[2].trim().replace(/^(['"])(.*)\1$/, '$2')]));
const PAINEL = `http://127.0.0.1:${env.PAINEL_PORT || 5195}`;
const auth = 'Basic ' + Buffer.from(`${env.PAINEL_USUARIO}:${env.PAINEL_SENHA}`).toString('base64');
const log = (...a) => console.log(new Date().toISOString(), ...a);

async function api(metodo, caminho, corpo) {
  const r = await fetch(PAINEL + '/api' + caminho, { method: metodo, headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

const entidades = s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
async function listar(id) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`);
  if (!r.ok) throw new Error(`Drive respondeu ${r.status} (a pasta continua liberada pelo link?)`);
  return (await r.text()).split('class="flip-entry"').slice(1).map(p => ({
    id: p.match(/id="entry-([\w-]+)"/)?.[1],
    nome: entidades(p.match(/class="flip-entry-title">([^<]*)</)?.[1] ?? '').trim(),
    pasta: p.includes('/drive/folders/'),
  })).filter(x => x.id && x.nome);
}

const chave = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Data de hoje na Bahia como número de dias.
const [ano, mes, dia] = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bahia' }).split('-').map(Number);
const hoje = Date.UTC(ano, mes - 1, dia) / 864e5;

function escolher(arquivos) {
  const imagens = arquivos.filter(a => !a.pasta && /\.(jpe?g|png|webp)$/i.test(a.nome));
  const promos = [], comuns = [];
  for (const a of imagens) {
    if (!/^promo/i.test(a.nome)) { comuns.push(a); continue; }
    const m = a.nome.match(/^promo\D*?(\d{1,2})[-._ ](\d{1,2})/i);
    if (!m) { log('  promo sem data no nome, ignorada:', a.nome); continue; }
    let quando = Date.UTC(ano, Number(m[2]) - 1, Number(m[1])) / 864e5;
    if (hoje - quando > 180) quando = Date.UTC(ano + 1, Number(m[2]) - 1, Number(m[1])) / 864e5;
    if (quando - hoje >= 0 && quando - hoje <= 3) promos.push({ ...a, quando });
  }
  if (promos.length) return promos.sort((a, b) => a.quando - b.quando)[0];
  comuns.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  return comuns.length ? comuns[hoje % comuns.length] : null;
}

const estado = fs.existsSync(ESTADO) ? JSON.parse(fs.readFileSync(ESTADO, 'utf8')) : {};
const eventos = (await api('GET', '/t/eventos')).filter(e => e.ativo);

for (const pasta of (await listar(PASTA)).filter(p => p.pasta)) {
  try {
    const evento = eventos.find(e => chave(e.nome) === chave(pasta.nome));
    if (!evento) { log(pasta.nome, '- sem evento ativo com esse nome'); continue; }
    const flyer = escolher(await listar(pasta.id));
    if (!flyer) { log(pasta.nome, '- sem flyer, arte do painel mantida'); continue; }
    const antes = estado[evento.id];
    if (antes?.arquivo === flyer.id && antes.url === evento.imagem_url) { log(pasta.nome, '- já está com', flyer.nome); continue; }
    // O painel só aceita JPG; o "-rj" faz o Drive converter (sem ele, PNG volta como PNG).
    const r = await fetch(`https://drive.google.com/thumbnail?id=${flyer.id}&sz=w1600-rj`);
    const dados = Buffer.from(await r.arrayBuffer());
    if (!r.ok || dados[0] !== 0xff || dados[1] !== 0xd8) throw new Error(`não consegui baixar ${flyer.nome}`);
    if (simular) { log(pasta.nome, '- usaria', flyer.nome, `(${dados.length} bytes)`); continue; }
    const { url } = await api('POST', '/imagens', { base64: dados.toString('base64') });
    await api('PUT', `/t/eventos/${evento.id}`, { imagem_url: url });
    estado[evento.id] = { arquivo: flyer.id, nome: flyer.nome, url };
    fs.writeFileSync(ESTADO, JSON.stringify(estado, null, 1));
    log(pasta.nome, '- arte trocada por', flyer.nome);
  } catch (e) {
    log(pasta.nome, '- ERRO:', e.message);
    process.exitCode = 1;
  }
}
