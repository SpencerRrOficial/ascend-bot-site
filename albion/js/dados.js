// Carrega os dados gerados pelo importador (albion/dados) e os textos editáveis (albion/textos).
// O meta.json é sempre conferido no servidor; os demais arquivos usam a "impressão" dos dados como versão,
// então o navegador só baixa de novo quando os dados mudam.

const DADOS = new URL('../dados/', import.meta.url);
const TEXTOS = new URL('../textos/', import.meta.url);

async function json(url, opcoes) {
  const resposta = await fetch(url, opcoes);
  if (!resposta.ok) throw new Error(`Não foi possível carregar ${url.pathname} (${resposta.status})`);
  return resposta.json();
}

export async function carregar() {
  const meta = await json(new URL('meta.json', DADOS), { cache: 'no-cache' });
  const v = encodeURIComponent(meta.impressao || meta.gerado_em || '');
  const arquivo = (pasta, nome) => json(new URL(`${nome}?v=${v}`, pasta));
  versao = v;
  const [zonas, avalon, cidades, faccoes, encantamento, nomes, textosZonas, textosTerreno, resumoTerreno] = await Promise.all([
    arquivo(DADOS, 'zonas.json'),
    arquivo(DADOS, 'avalon.json'),
    arquivo(DADOS, 'cidades.json'),
    arquivo(DADOS, 'faccoes.json'),
    arquivo(DADOS, 'encantamento.json'),
    json(new URL('nomes.json', TEXTOS), { cache: 'no-cache' }),
    json(new URL('zonas.json', TEXTOS), { cache: 'no-cache' }),
    json(new URL('terreno.json', TEXTOS), { cache: 'no-cache' }),
    // resumo do terreno (pesca, água, criaturas por zona): se faltar, o site funciona sem ele
    json(new URL('terreno/resumo.json', DADOS), { cache: 'no-cache' }).catch(() => ({ zonas: {} })),
  ]);
  versaoTerreno = encodeURIComponent(resumoTerreno.impressao || v);
  return { meta, zonas, avalon, cidades, faccoes, encantamento, nomes, textosZonas, textosTerreno, resumoTerreno };
}

let versao = '';
let minimapas = null;

/** Mini mapas de todas as zonas: só baixa na primeira vez que alguém abre uma zona. */
export function carregarMinimapas() {
  if (!minimapas) {
    minimapas = json(new URL(`minimapas.json?v=${versao}`, DADOS)).catch((erro) => { minimapas = null; throw erro; });
  }
  return minimapas;
}

const terrenos = new Map();
let versaoTerreno = '';

/** Terreno de uma zona (água, estradas, árvores, prédios, pesca...): baixa só quando a zona é aberta. */
export function carregarTerreno(id) {
  if (!terrenos.has(id)) {
    terrenos.set(id, json(new URL(`terreno/${id}.json?v=${versaoTerreno}`, DADOS)).catch(() => { terrenos.delete(id); return null; }));
  }
  return terrenos.get(id);
}

/** Texto sem acentos e em minúsculas, para a busca. */
export function normalizar(texto) {
  return (texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
