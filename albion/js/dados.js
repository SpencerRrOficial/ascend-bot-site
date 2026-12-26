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
  const [zonas, avalon, cidades, faccoes, encantamento, nomes] = await Promise.all([
    arquivo(DADOS, 'zonas.json'),
    arquivo(DADOS, 'avalon.json'),
    arquivo(DADOS, 'cidades.json'),
    arquivo(DADOS, 'faccoes.json'),
    arquivo(DADOS, 'encantamento.json'),
    json(new URL('nomes.json', TEXTOS), { cache: 'no-cache' }),
  ]);
  return { meta, zonas, avalon, cidades, faccoes, encantamento, nomes };
}

/** Texto sem acentos e em minúsculas, para a busca. */
export function normalizar(texto) {
  return (texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
