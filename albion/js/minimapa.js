// Mini mapa de uma zona: desenhado por nós a partir das posições internas que os arquivos do jogo trazem
// (saídas, dungeons, castelos, muralhas, banco, mercado, portais...). O jogo mostra cada zona girada, como um
// losango; usamos o mesmo giro do mapa do mundo, então o norte do mini mapa bate com o do mapa grande.

import { BIOMAS, ICONES, novaSaida, juntar } from './paisagem.js';

const NS = 'http://www.w3.org/2000/svg';
const GIRO = (317.5 * Math.PI) / 180;   // mesmo valor do importador (GIRO_LOCAL)
const RAIO = 50;                         // meia largura do mini mapa, em unidades do desenho

function el(nome, atributos = {}) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}

// Ícones extras do mini mapa (caixa de -1 a 1).
const GLIFOS = {
  ...ICONES,
  banco: 'M-.9 -.2L0 -.85L.9 -.2ZM-.75 -.1H.75V.1H-.75ZM-.6 .15H-.35V.65H-.6ZM-.12 .15H.12V.65H-.12ZM.35 .15H.6V.65H.35ZM-.85 .72H.85V.92H-.85Z',
  mercado: 'M-.9 -.2L-.6 -.8H.6L.9 -.2ZM-.75 -.1H.75V.9H.35V.3H-.35V.9H-.75Z',
  mercado_negro: 'M-.9 -.2L-.6 -.8H.6L.9 -.2ZM-.75 -.1H.75V.9H.35V.3H-.35V.9H-.75Z',
  porto: 'M-.12 -.9H.12V.55Q.55 .45 .7 .1L.9 .2Q.75 .9 0 .9Q-.75 .9 -.9 .2L-.7 .1Q-.55 .45 -.12 .55ZM-.45 -.45H.45V-.25H-.45Z',
  arena: 'M-.85 -.65L-.6 -.9L.85 .55L.6 .8ZM.85 -.65L.6 -.9L-.85 .55L-.6 .8Z',
  expedicao: 'M-.6 .95V-.95H-.38V-.85L.75 -.5L-.38 -.12V.95Z',
  mercador_ilhas: 'M-.85 .3H.85L.6 .85H-.6ZM-.1 .25V-.9L.7 .15Z',
  temporada_gvg: 'M0 -.95L.28 -.3L.95 -.28L.43 .15L.6 .85L0 .45L-.6 .85L-.43 .15L-.95 -.28L-.28 -.3Z',
  portal_cidade: ICONES.portal_teleporte,
  dungeon_corrompida: ICONES.dungeon_grupo,
  dungeon_elite: ICONES.dungeon_grupo,
  contrabandista: ICONES.covil_contrabandistas,
  viagem_faccao: 'M-.9 0L0 -.9L.9 0L0 .9ZM-.45 0L0 -.45L.45 0L0 .45Z',
  posto_faccao: 'M-.8 -.7H.8V.1Q.8 .7 0 .95Q-.8 .7 -.8 .1Z',
  loja_faccao: 'M-.8 -.7H.8V.1Q.8 .7 0 .95Q-.8 .7 -.8 .1Z',
  recrutador: 'M0 -.9A.38 .38 0 1 1 0 -.14A.38 .38 0 1 1 0 -.9ZM-.7 .95Q-.7 .05 0 .05Q.7 .05 .7 .95Z',
  posto: 'M-.9 .85L0 -.85L.9 .85ZM-.25 .85L0 .25L.25 .85Z',
  recurso: 'M0 -.75A.75 .75 0 1 1 0 .75A.75 .75 0 1 1 0 -.75Z',
  recurso_estatico: 'M0 -.9L.8 0L0 .9L-.8 0Z',
  saida: 'M-.55 -.8L.55 0L-.55 .8L-.25 0Z',
};

// Grupos da legenda (o usuário pode esconder cada um).
export const GRUPOS = [
  { chave: 'saidas', nome: 'Saídas', tipos: ['saida'] },
  { chave: 'dungeons', nome: 'Dungeons', tipos: ['dungeon_grupo', 'dungeon_solo', 'dungeon_elite', 'dungeon_corrompida'] },
  { chave: 'castelos', nome: 'Castelos e torres', tipos: ['castelo', 'torre', 'posto_castelo', 'muro', 'portao'] },
  { chave: 'cidade', nome: 'Serviços', tipos: ['banco', 'mercado', 'mercado_negro', 'porto', 'arena', 'expedicao', 'mercador_ilhas', 'temporada_gvg', 'loja_faccao', 'recrutador'] },
  { chave: 'portais', nome: 'Portais e viagem', tipos: ['portal_cidade', 'portal_teleporte', 'portal_inferno', 'viagem_faccao'] },
  { chave: 'outros', nome: 'Outros', tipos: ['contrabandista', 'posto', 'posto_faccao', 'recurso', 'recurso_estatico', 'covil_contrabandistas'] },
];
const GRUPO_DO_TIPO = Object.fromEntries(GRUPOS.flatMap((g) => g.tipos.map((t) => [t, g.chave])));
const TAMANHO = { castelo: 3.3, torre: 2.6, saida: 2.4, muro: 0, portao: 0 };

/**
 * Desenha o mini mapa dentro de `svg`.
 * z: a zona; mini: { min, max, p }; nomesLugares: id -> nome; rotulos: textos.pontos; aoTocar(info): toque num ícone.
 */
export function desenharMinimapa(svg, z, mini, { nomesLugares, rotulos, zonas, aoTocar }) {
  let [x0, y0] = mini.min, [x1, y1] = mini.max;
  // Nas cidades a área do jogo é bem maior que a parte usada: enquadra só onde há pontos.
  if (mini.p.length > 1) {
    const xs = mini.p.map((p) => p[1]), ys = mini.p.map((p) => p[2]);
    const lado = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (lado > 0 && lado < 0.6 * Math.max(x1 - x0, y1 - y0)) {
      const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2, m = lado * 0.62;
      [x0, y0, x1, y1] = [mx - m, my - m, mx + m, my + m];
    }
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, meia = Math.max(x1 - x0, y1 - y0) / 2 || 1;
  const cg = Math.cos(GIRO), sg = Math.sin(GIRO);
  // posição interna do jogo -> desenho (girado, Y da tela para baixo)
  const pos = (lx, ly) => {
    const u = (lx - cx) / meia, v = (ly - cy) / meia;
    return [(u * cg - v * sg) * RAIO / Math.SQRT2, -(u * sg + v * cg) * RAIO / Math.SQRT2];
  };
  const contorno = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([a, b]) => pos(a, b));
  const padX = 24, padY = 9;   // espaço para os nomes das saídas
  svg.setAttribute('viewBox', `${-RAIO - padX} ${-RAIO - padY} ${2 * (RAIO + padX)} ${2 * (RAIO + padY)}`);
  svg.replaceChildren();

  const d = 'M' + contorno.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join('L') + 'Z';
  svg.append(el('path', { d, class: 'mm-agua' }));
  svg.append(el('path', { d, class: `mm-chao bioma-${z.bioma || 'nenhum'} cat-${z.cat}` }));

  // paisagem do bioma, com bem mais detalhe que no mapa grande
  if (BIOMAS[z.bioma] && z.cat !== 'cidade') {
    // desenha numa zona menor e amplia, para as árvores e montanhas ficarem maiores que no mapa do mundo
    const K = 2.3;
    const out = novaSaida();
    BIOMAS[z.bioma]({ id: 'mm' + z.id, x: 0, y: 0, densidade: 2.2 }, contorno.map(([a, b]) => [a / K, b / K]), out);
    const g = el('g', { class: 'paisagem', 'aria-hidden': 'true', transform: `scale(${K})` });
    for (const [classe, dd] of Object.entries(juntar(out))) if (dd) g.append(el('path', { d: dd, class: `p-${classe}` }));
    svg.append(g);
  }

  // estradas: do centro até cada saída
  const estradas = mini.p.filter((p) => p[0] === 'saida').map((p) => {
    const [a, b] = pos(p[1], p[2]);
    return `M0 0Q${(a * 0.5 + b * 0.12).toFixed(1)} ${(b * 0.5 - a * 0.12).toFixed(1)} ${a.toFixed(1)} ${b.toFixed(1)}`;
  }).join('');
  if (estradas) svg.append(el('path', { d: estradas, class: 'mm-estrada' }));

  // muralhas dos castelos: pontinhos
  const muros = mini.p.filter((p) => p[0] === 'muro' || p[0] === 'portao').map((p) => {
    const [a, b] = pos(p[1], p[2]);
    const r = p[0] === 'portao' ? 0.75 : 0.45;
    return `M${(a - r).toFixed(2)} ${b.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  }).join('');
  if (muros) svg.append(el('path', { d: muros, class: 'mm-muro', 'data-grupo': 'castelos' }));

  const camada = el('g', { class: 'mm-pontos' });
  const rotulosCamada = el('g', { class: 'mm-rotulos' });
  // "recurso" no mesmo lugar de um "recurso fixo" é o mesmo ponto: mostra só o fixo, que tem o tier
  const fixos = new Set(mini.p.filter((p) => p[0] === 'recurso_estatico').map((p) => `${p[1]} ${p[2]}`));
  for (const p of mini.p) {
    const [tipo, lx, ly, detalhe, extra] = p;
    if (tipo === 'muro' || tipo === 'portao' || !GLIFOS[tipo]) continue;
    if (tipo === 'recurso' && fixos.has(`${lx} ${ly}`)) continue;
    const [a, b] = pos(lx, ly);
    const tam = TAMANHO[tipo] || 2.2;
    const grupo = GRUPO_DO_TIPO[tipo] || 'outros';
    let nome = rotulos[tipo] || tipo;
    let destino = null;
    if (tipo === 'saida') {
      destino = detalhe;
      nome = `${rotulos.saida || 'Saída para'} ${nomesLugares[detalhe] || detalhe}`;
    } else if (detalhe && (tipo === 'castelo' || tipo === 'torre')) {
      nome = `${nome}: ${detalhe}`;
    }
    const icone = el('g', { class: `mm-ponto mm-${tipo}`, 'data-grupo': grupo, transform: `translate(${a.toFixed(2)} ${b.toFixed(2)})` });
    icone.append(el('circle', { r: tam * 1.25, class: 'mm-fundo' }));
    let glifo;
    if (tipo === 'saida') {
      const ang = (Math.atan2(b, a) * 180) / Math.PI;   // seta apontando para fora da zona
      glifo = el('path', { d: GLIFOS.saida, transform: `rotate(${ang.toFixed(0)}) scale(${tam * 0.8})` });
    } else {
      glifo = el('path', { d: GLIFOS[tipo], transform: `scale(${tam * 0.8})` });
    }
    icone.append(glifo);
    const titulo = el('title');
    titulo.textContent = nome;
    icone.append(titulo);
    // todo ícone é tocável: mostra as informações dele (e, nas saídas, o botão para ir à zona vizinha)
    icone.classList.add('mm-clicavel');
    icone.setAttribute('role', 'button');
    icone.setAttribute('tabindex', '0');
    icone.setAttribute('aria-label', nome);
    const tocar = () => {
      svg.querySelector('.mm-ativo')?.classList.remove('mm-ativo');
      icone.classList.add('mm-ativo');
      aoTocar({ tipo, detalhe, extra, nome, destino: destino && zonas.has(destino) ? destino : null });
    };
    icone.addEventListener('click', tocar);
    icone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocar(); } });
    camada.append(icone);

    // nome do destino das saídas, empurrado para fora do losango
    if (tipo === 'saida') {
      const dist = Math.hypot(a, b) || 1;
      const fx = a + (a / dist) * 6.5, fy = b + (b / dist) * 6.5;
      const t = el('text', { x: fx.toFixed(1), y: fy.toFixed(1), class: 'mm-rotulo', 'data-grupo': 'saidas',
                             'text-anchor': Math.abs(a / dist) < 0.3 ? 'middle' : a > 0 ? 'start' : 'end' });
      t.textContent = nomesLugares[detalhe] || detalhe;
      rotulosCamada.append(t);
    }
  }
  svg.append(camada, rotulosCamada);

  // quantos de cada grupo existem (para a legenda)
  const contagem = {};
  for (const p of mini.p) {
    const g = GRUPO_DO_TIPO[p[0]];
    if (p[0] === 'recurso' && fixos.has(`${p[1]} ${p[2]}`)) continue;
    if (g && p[0] !== 'muro' && p[0] !== 'portao') contagem[g] = (contagem[g] || 0) + 1;
  }
  return contagem;
}
