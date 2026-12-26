// Paisagem ilustrada do mapa: árvores, pântanos, campos, colinas, montanhas, estradas e os pontos de interesse
// (castelos, torres, dungeons, portais). Tudo desenhado por nós em SVG, a partir dos dados de cada zona.
// Para ficar leve no celular, cada tipo de desenho vira UM caminho só, com todas as peças juntas.

// ------------------------------------------------------------ utilidades

/** Gerador de números "aleatórios" sempre igual para a mesma zona (o mapa não muda a cada visita). */
function sorteio(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const f = (n) => Math.round(n * 100) / 100;

function dentro(poligono, x, y) {
  let d = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [ax, ay] = poligono[i], [bx, by] = poligono[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) d = !d;
  }
  return d;
}

function distBorda(poligono, x, y) {
  let menor = Infinity;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [ax, ay] = poligono[i], [bx, by] = poligono[j];
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l));
    menor = Math.min(menor, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return menor;
}

/** Sorteia até `n` lugares dentro da zona, longe da borda, do rótulo central e uns dos outros. */
function lugares(z, poligono, n, { folga = 1.2, centro = 3.2, entre = 1.6, tentativas = 14 } = {}) {
  n = Math.round(n * (z.densidade || 1));
  const r = sorteio(z.id + n);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poligono) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = z.x, cy = -z.y, achados = [];
  for (let i = 0; i < n * tentativas && achados.length < n; i++) {
    const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0);
    if (!dentro(poligono, x, y) || distBorda(poligono, x, y) < folga) continue;
    if (Math.hypot(x - cx, (y - cy) * 1.6) < centro) continue;    // deixa o nome da zona legível
    if (achados.some((p) => Math.hypot(p.x - x, p.y - y) < entre)) continue;
    achados.push({ x, y, s: 0.75 + r() * 0.5, r });
  }
  return achados.sort((a, b) => a.y - b.y);   // de trás para a frente
}

function circulo(x, y, r) {
  return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
}

// ------------------------------------------------------------ desenhos de cada bioma

export const BIOMAS = {
  floresta(z, pol, out) {
    for (const p of lugares(z, pol, 26, { entre: 1.5, folga: 1 })) {
      const r = 1.05 * p.s;
      out.arvSombra.push(circulo(p.x + r * 0.3, p.y + r * 0.35, r));
      out.arvCopa.push(circulo(p.x, p.y, r));
      out.arvLuz.push(circulo(p.x - r * 0.32, p.y - r * 0.34, r * 0.42));
    }
  },
  pantano(z, pol, out) {
    for (const p of lugares(z, pol, 5, { entre: 4.5, folga: 2.4 })) {
      const rx = 1.8 * p.s + p.r() * 0.8, ry = rx * 0.48;
      out.agua.push(`M${f(p.x - rx)} ${f(p.y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`);
    }
    for (const p of lugares(z, pol, 18, { entre: 1.8, folga: 1 })) {
      const h = 1.3 * p.s;
      out.junco.push(`M${f(p.x - 0.5)} ${f(p.y)}q-0.1 ${f(-h * 0.6)} -0.45 ${f(-h)}M${f(p.x)} ${f(p.y)}q0 ${f(-h * 0.7)} 0.1 ${f(-h * 1.25)}M${f(p.x + 0.5)} ${f(p.y)}q0.15 ${f(-h * 0.6)} 0.5 ${f(-h * 0.95)}`);
    }
  },
  estepe(z, pol, out) {
    for (const p of lugares(z, pol, 22, { entre: 1.7, folga: 0.9 })) {
      const h = 0.9 * p.s;
      out.capim.push(`M${f(p.x - 0.7)} ${f(p.y)}q0.2 ${f(-h)} 0.7 ${f(-h * 1.1)}M${f(p.x)} ${f(p.y)}l0 ${f(-h * 1.3)}M${f(p.x + 0.7)} ${f(p.y)}q-0.2 ${f(-h)} -0.7 ${f(-h * 1.1)}`);
    }
    for (const p of lugares(z, pol, 5, { entre: 3, folga: 1.6 })) {
      out.arbusto.push(circulo(p.x, p.y, 0.55 * p.s), circulo(p.x + 0.7, p.y + 0.15, 0.42 * p.s));
    }
  },
  terras_altas(z, pol, out) {
    for (const p of lugares(z, pol, 8, { entre: 3.2, folga: 1.8 })) {
      const w = 2.3 * p.s, h = 1.5 * p.s;
      out.colina.push(`M${f(p.x - w)} ${f(p.y)}Q${f(p.x - w * 0.2)} ${f(p.y - h * 1.9)} ${f(p.x + w)} ${f(p.y)}Z`);
      out.colinaLuz.push(`M${f(p.x - w * 0.8)} ${f(p.y - h * 0.15)}Q${f(p.x - w * 0.35)} ${f(p.y - h * 1.2)} ${f(p.x + w * 0.05)} ${f(p.y - h * 0.92)}`);
    }
    for (const p of lugares(z, pol, 6, { entre: 2.2, folga: 1.2 })) {
      out.pedra.push(circulo(p.x, p.y, 0.38 * p.s));
    }
  },
  montanha(z, pol, out) {
    for (const p of lugares(z, pol, 7, { entre: 3.6, folga: 2, centro: 3.8 })) {
      const w = 2.6 * p.s, h = 3.3 * p.s, topo = p.x + (p.r() - 0.5) * w * 0.4;
      out.monte.push(`M${f(p.x - w)} ${f(p.y)}L${f(topo)} ${f(p.y - h)}L${f(p.x + w)} ${f(p.y)}Z`);
      out.monteSombra.push(`M${f(topo)} ${f(p.y - h)}L${f(p.x + w)} ${f(p.y)}L${f(topo + w * 0.15)} ${f(p.y)}Z`);
      const n = 0.34;
      out.neve.push(`M${f(topo - w * n)} ${f(p.y - h * (1 - n))}L${f(topo)} ${f(p.y - h)}L${f(topo + w * n)} ${f(p.y - h * (1 - n))}L${f(topo + w * 0.08)} ${f(p.y - h * (1 - n * 0.7))}Z`);
    }
  },
};

// ------------------------------------------------------------ pontos de interesse (posição vinda dos dados)

export const ICONES = {
  // cada desenho é feito numa caixa de -1 a 1 e depois posicionado e escalado
  castelo: 'M-1 1V-.25H-.7V-.65H-.38V-.25H-.16V-.65H.16V-.25H.38V-.65H.7V-.25H1V1ZM-.25 1V.4Q0 .1 .25 .4V1Z',
  torre: 'M-.42 1V-.35H-.6V-.85H-.25V-.6H0V-.85H.25V-.6H.6V-.35H.42V1Z',
  posto_castelo: 'M-.1 1V-1H.12V-.85L.8 -.62L.12 -.38V1Z',
  dungeon_grupo: 'M-1 1Q-1 -1 0 -1Q1 -1 1 1ZM-.5 1Q-.5 -.3 0 -.3Q.5 -.3 .5 1Z',
  dungeon_solo: 'M-.8 1Q-.8 -.7 0 -.7Q.8 -.7 .8 1ZM-.35 1Q-.35 0 0 0Q.35 0 .35 1Z',
  portal_teleporte: 'M0 -1A.75 1 0 1 1 0 1A.75 1 0 1 1 0 -1ZM0 -.6A.42 .6 0 1 0 0 .6A.42 .6 0 1 0 0 -.6Z',
  portal_inferno: 'M0 -1A.75 1 0 1 1 0 1A.75 1 0 1 1 0 -1ZM0 -.6A.42 .6 0 1 0 0 .6A.42 .6 0 1 0 0 -.6Z',
  covil_contrabandistas: 'M-.9 .7L.7 -.9L.9 -.7L-.7 .9ZM.9 .7L-.7 -.9L-.9 -.7L.7 .9Z',
};
export const NOMES_PONTOS = {
  castelo: 'Castelo', torre: 'Torre de vigia', posto_castelo: 'Posto do castelo', dungeon_grupo: 'Dungeon de grupo',
  dungeon_solo: 'Dungeon solo', portal_teleporte: 'Portal de teleporte', portal_inferno: 'Portal do inferno',
  covil_contrabandistas: 'Covil dos contrabandistas',
};
export const TAMANHO = { castelo: 1.35, torre: 1.05, posto_castelo: 0.9, dungeon_grupo: 1, dungeon_solo: 0.85,
                  portal_teleporte: 1, portal_inferno: 1, covil_contrabandistas: 0.9 };

// ------------------------------------------------------------ montagem

/**
 * Devolve os caminhos da paisagem e dos pontos, prontos para virar <path>.
 * zonas: as do zonas.json. Coordenadas da tela: (x, -y).
 */
export function novaSaida() {
  return { arvSombra: [], arvCopa: [], arvLuz: [], agua: [], junco: [], capim: [], arbusto: [],
           colina: [], colinaLuz: [], pedra: [], monte: [], monteSombra: [], neve: [], estrada: [] };
}

export function juntar(out) {
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('')]));
}

export function desenharPaisagem(zonas) {
  const out = novaSaida();
  const pontos = [];
  for (const z of zonas) {
    const pol = z.forma.map(([x, y]) => [x, -y]);
    if (z.cat !== 'cidade' && BIOMAS[z.bioma]) BIOMAS[z.bioma](z, pol, out);
    // estradas: do centro da zona até cada saída, com uma curva leve
    const r = sorteio('estrada' + z.id);
    for (const p of z.pontos || []) {
      if (p.t === 'saida') {
        const mx = (z.x + p.x) / 2 + (r() - 0.5) * 2, my = (-z.y - p.y) / 2 + (r() - 0.5) * 2;
        out.estrada.push(`M${f(z.x)} ${f(-z.y)}Q${f(mx)} ${f(my)} ${f(p.x)} ${f(-p.y)}`);
      } else if (ICONES[p.t]) {
        pontos.push({ ...p, zona: z, d: ICONES[p.t], transform: `translate(${f(p.x)} ${f(-p.y)}) scale(${TAMANHO[p.t]})` });
      }
    }
    if (z.cat === 'cidade') {
      pontos.push({ t: 'cidade', zona: z, x: z.x, y: z.y, d: ICONES.castelo, transform: `translate(${f(z.x)} ${f(-z.y - 2.8)}) scale(2.4)` });
    }
  }
  return { caminhos: juntar(out), pontos };
}
