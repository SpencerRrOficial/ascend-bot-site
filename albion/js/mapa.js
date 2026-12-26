// Desenha o mapa do mundo em SVG a partir das zonas e cuida de zoom, arrastar e toque.
// Coordenadas: as do jogo (worldmapposition). O eixo Y é invertido para a Zona Preta ficar ao norte.

import { desenharPaisagem, NOMES_PONTOS } from './paisagem.js';

const NS = 'http://www.w3.org/2000/svg';
const MARGEM = 14;
const ZOOM_MAX = 16;      // quanto dá para aproximar, em relação ao mapa inteiro
const ZOOM_MIN = 0.85;
const LIMITE_TOQUE = 8;   // px que o dedo pode andar e ainda contar como toque

function el(nome, atributos = {}) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}

function caminho(forma) {
  return 'M' + forma.map(([x, y]) => `${x} ${-y}`).join('L') + 'Z';
}

const semAnimacao = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Mapa {
  constructor(svg, zonas, { aoSelecionar } = {}) {
    this.svg = svg;
    this.zonas = new Map(zonas.map((z) => [z.id, z]));
    this.aoSelecionar = aoSelecionar || (() => {});
    this.ponteiros = new Map();
    this.selecionada = null;
    this.montar(zonas);
    this.ouvir();
    this.verTudo(false);
    new ResizeObserver(() => this.aplicar()).observe(svg);
  }

  montar(zonas) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const z of zonas) for (const [x, y] of z.forma) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, -y); y1 = Math.max(y1, -y);
    }
    this.limites = { x: x0 - MARGEM, y: y0 - MARGEM, w: x1 - x0 + 2 * MARGEM, h: y1 - y0 + 2 * MARGEM };

    const L = this.limites;
    const sem = { 'aria-hidden': 'true' };

    // Oceano: fundo com ondas desenhadas (padrão repetido).
    const defs = el('defs');
    const ondas = el('pattern', { id: 'albion-ondas', width: 26, height: 12, patternUnits: 'userSpaceOnUse' });
    ondas.append(el('path', { d: 'M0 8 q6.5 -5 13 0 t13 0', class: 'onda' }));
    defs.append(ondas);
    const oceano = el('rect', { x: L.x - L.w, y: L.y - L.h, width: L.w * 3, height: L.h * 3, class: 'oceano', ...sem });
    const oceanoOndas = el('rect', { x: L.x - L.w, y: L.y - L.h, width: L.w * 3, height: L.h * 3,
                                     fill: 'url(#albion-ondas)', class: 'oceano-ondas', ...sem });

    // Costa: o contorno de todas as zonas juntas, desenhado largo por baixo (água rasa + areia).
    const todas = zonas.map((z) => caminho(z.forma)).join('');
    const aguaRasa = el('path', { d: todas, class: 'agua-rasa', 'vector-effect': 'non-scaling-stroke', ...sem });
    const areia = el('path', { d: todas, class: 'areia', 'vector-effect': 'non-scaling-stroke', ...sem });

    const camadaZonas = el('g', { class: 'zonas' });
    const rotulos = el('g', { class: 'rotulos', ...sem });

    // Paisagem ilustrada (árvores, montanhas, campos...) e estradas: um caminho por tipo de desenho.
    const { caminhos, pontos } = desenharPaisagem(zonas);
    const paisagem = el('g', { class: 'paisagem', ...sem });
    for (const [classe, d] of Object.entries(caminhos)) {
      if (d) paisagem.append(el('path', { d, class: `p-${classe}`, ...(classe === 'estrada' ? { 'vector-effect': 'non-scaling-stroke' } : {}) }));
    }
    // Castelos, torres, dungeons e portais: cada um é um elemento, para mostrar o nome ao passar o mouse.
    const camadaPontos = el('g', { class: 'pontos' });
    this.pontosDaZona = new Map();
    for (const p of pontos) {
      const icone = el('path', { d: p.d, transform: p.transform, class: `ponto ponto-${p.t}`, 'data-id': p.zona.id,
                                 'vector-effect': 'non-scaling-stroke' });
      const titulo = el('title');
      titulo.textContent = p.t === 'cidade' ? p.zona.nome : `${NOMES_PONTOS[p.t]}${p.nome ? ': ' + p.nome : ''} · ${p.zona.nome}`;
      icone.append(titulo);
      camadaPontos.append(icone);
      if (!this.pontosDaZona.has(p.zona.id)) this.pontosDaZona.set(p.zona.id, []);
      this.pontosDaZona.get(p.zona.id).push(icone);
    }

    this.elementos = new Map();
    for (const z of zonas) {
      const p = el('path', { d: caminho(z.forma), class: `zona cat-${z.cat} bioma-${z.bioma || 'nenhum'}`, 'data-id': z.id,
                             'vector-effect': 'non-scaling-stroke' });
      const titulo = el('title');
      titulo.textContent = z.nome;
      p.append(titulo);
      camadaZonas.append(p);
      this.elementos.set(z.id, p);

      const nome = el('text', { x: z.x, y: -z.y, class: `rotulo ${z.cat === 'cidade' ? 'rotulo-cidade' : ''}` });
      nome.textContent = z.nome;
      rotulos.append(nome);
      if (z.tier && z.cat !== 'cidade') {
        const t = el('text', { x: z.x, y: -z.y, dy: '1.25em', class: 'rotulo-tier' });
        t.textContent = `T${z.tier}`;
        rotulos.append(t);
      }
    }
    this.camada = el('g');
    this.camada.append(oceano, oceanoOndas, aguaRasa, areia, camadaZonas, paisagem, camadaPontos, rotulos);
    this.svg.replaceChildren(defs, this.camada);
  }

  /** 'terreno' (cores do bioma + borda de perigo) ou 'perigo' (só as cores de PvP). */
  modo(nome) {
    this.svg.classList.toggle('modo-perigo', nome === 'perigo');
  }

  // ------------------------------------------------------------ visão (viewBox)

  aplicar() {
    const v = this.visao;
    if (!v) return;
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    const largura = this.svg.clientWidth || 1, altura = this.svg.clientHeight || 1;
    const unidade = Math.max(v.w / largura, v.h / altura);   // unidades do mapa por pixel de tela
    this.svg.style.setProperty('--u', unidade);
    // rótulos aparecem conforme o tamanho de uma zona na tela (uma zona tem uns 20 de diâmetro no mapa)
    const zonaNaTela = 20 / unidade;
    this.svg.classList.toggle('zoom-medio', zonaNaTela >= 34);
    this.svg.classList.toggle('zoom-perto', zonaNaTela >= 74);
  }

  limitar(v) {
    // escala = quanto do mapa cabe na visão (1 = o mapa inteiro, no lado que mais aperta)
    const L = this.limites;
    const escala = Math.max(v.w / L.w, v.h / L.h);
    const alvo = Math.min(Math.max(escala, 1 / ZOOM_MAX), 1 / ZOOM_MIN * this.folgaTela());
    const f = alvo / escala;
    const w = v.w * f, h = v.h * f;
    const cx = Math.min(Math.max(v.x + v.w / 2, L.x), L.x + L.w);
    const cy = Math.min(Math.max(v.y + v.h / 2, L.y), L.y + L.h);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  /** Em telas com proporção diferente do mapa, a visão "mapa inteiro" sobra de um lado: aceita essa folga. */
  folgaTela() {
    const L = this.limites;
    const largura = this.svg.clientWidth || L.w, altura = this.svg.clientHeight || L.h;
    const tela = largura / altura, mapa = L.w / L.h;
    return Math.max(tela / mapa, mapa / tela);
  }

  /** Converte um ponto da tela (px) para coordenadas do mapa. */
  ponto(cx, cy) {
    const p = this.svg.createSVGPoint();
    p.x = cx; p.y = cy;
    return p.matrixTransform(this.svg.getScreenCTM().inverse());
  }

  zoomEm(cx, cy, fator) {
    const p = this.ponto(cx, cy);
    const v = this.visao;
    const novo = { w: v.w / fator, h: v.h / fator };
    novo.x = p.x - (p.x - v.x) / fator;
    novo.y = p.y - (p.y - v.y) / fator;
    this.visao = this.limitar(novo);
    this.aplicar();
  }

  mover(dxTela, dyTela) {
    const a = this.ponto(0, 0), b = this.ponto(dxTela, dyTela);
    const v = this.visao;
    this.visao = this.limitar({ ...v, x: v.x - (b.x - a.x), y: v.y - (b.y - a.y) });
    this.aplicar();
  }

  irPara(alvo, animar = true) {
    alvo = this.limitar(alvo);
    if (!animar || semAnimacao() || !this.visao) { this.visao = alvo; this.aplicar(); return; }
    const inicio = { ...this.visao }, t0 = performance.now(), duracao = 380;
    cancelAnimationFrame(this.animacao);
    const passo = (agora) => {
      const t = Math.min(1, (agora - t0) / duracao), e = 1 - Math.pow(1 - t, 3);
      this.visao = { x: inicio.x + (alvo.x - inicio.x) * e, y: inicio.y + (alvo.y - inicio.y) * e,
                     w: inicio.w + (alvo.w - inicio.w) * e, h: inicio.h + (alvo.h - inicio.h) * e };
      this.aplicar();
      if (t < 1) this.animacao = requestAnimationFrame(passo);
    };
    this.animacao = requestAnimationFrame(passo);
  }

  verTudo(animar = true) {
    const L = this.limites;
    const largura = this.svg.clientWidth || L.w, altura = this.svg.clientHeight || L.h;
    // ajusta a proporção da tela para o mapa caber inteiro
    let w = L.w, h = L.h;
    if (w / h < largura / altura) w = h * largura / altura; else h = w * altura / largura;
    this.irPara({ x: L.x + L.w / 2 - w / 2, y: L.y + L.h / 2 - h / 2, w, h }, animar);
  }

  focar(id, animar = true) {
    const z = this.zonas.get(id);
    if (!z) return;
    const largura = this.svg.clientWidth || 1, altura = this.svg.clientHeight || 1;
    const w = this.limites.w / 5, h = w * altura / largura;
    // no celular a ficha cobre a parte de baixo: sobe um pouco a zona
    const desloca = largura < 900 ? h * 0.18 : 0;
    this.irPara({ x: z.x - w / 2, y: -z.y - h / 2 + desloca, w, h }, animar);
  }

  // ------------------------------------------------------------ seleção e filtros

  selecionar(id, { avisar = true } = {}) {
    if (this.selecionada) this.elementos.get(this.selecionada)?.classList.remove('selecionada');
    this.selecionada = id && this.zonas.has(id) ? id : null;
    if (this.selecionada) {
      const p = this.elementos.get(this.selecionada);
      p.classList.add('selecionada');
      p.parentNode.append(p);   // desenha por cima das vizinhas
    }
    if (avisar) this.aoSelecionar(this.selecionada ? this.zonas.get(this.selecionada) : null);
  }

  /** Apaga as zonas que não passam no filtro. */
  filtrar(teste) {
    let visiveis = 0;
    for (const [id, p] of this.elementos) {
      const passa = teste(this.zonas.get(id));
      p.classList.toggle('apagada', !passa);
      for (const icone of this.pontosDaZona.get(id) || []) icone.classList.toggle('apagada', !passa);
      if (passa) visiveis++;
    }
    this.svg.classList.toggle('filtrando', visiveis < this.elementos.size);
    return visiveis;
  }

  // ------------------------------------------------------------ eventos

  ouvir() {
    const svg = this.svg;
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomEm(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018)));
    }, { passive: false });

    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId);
      this.ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.ponteiros.size === 1) this.toque = { x: e.clientX, y: e.clientY, t: performance.now(), alvo: e.target };
      else this.toque = null;   // dois dedos: é pinça, não toque
    });

    svg.addEventListener('pointermove', (e) => {
      const anterior = this.ponteiros.get(e.pointerId);
      if (!anterior) return;
      const atual = { x: e.clientX, y: e.clientY };
      if (this.ponteiros.size === 1) {
        if (this.toque && Math.hypot(atual.x - this.toque.x, atual.y - this.toque.y) > LIMITE_TOQUE) this.toque = null;
        if (!this.toque) this.mover(atual.x - anterior.x, atual.y - anterior.y);
      } else if (this.ponteiros.size === 2) {
        const [outro] = [...this.ponteiros].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
        const dAntes = Math.hypot(anterior.x - outro.x, anterior.y - outro.y);
        const dAgora = Math.hypot(atual.x - outro.x, atual.y - outro.y);
        const meioAntes = { x: (anterior.x + outro.x) / 2, y: (anterior.y + outro.y) / 2 };
        const meioAgora = { x: (atual.x + outro.x) / 2, y: (atual.y + outro.y) / 2 };
        if (dAntes > 0) this.zoomEm(meioAntes.x, meioAntes.y, dAgora / dAntes);
        this.mover(meioAgora.x - meioAntes.x, meioAgora.y - meioAntes.y);
      }
      this.ponteiros.set(e.pointerId, atual);
    });

    const soltar = (e) => {
      if (!this.ponteiros.has(e.pointerId)) return;
      this.ponteiros.delete(e.pointerId);
      if (e.type === 'pointerup' && this.toque && performance.now() - this.toque.t < 600) {
        const alvo = this.toque.alvo.closest?.('[data-id]');
        this.selecionar(alvo ? alvo.getAttribute('data-id') : null);
      }
      this.toque = null;
    };
    svg.addEventListener('pointerup', soltar);
    svg.addEventListener('pointercancel', soltar);

    svg.addEventListener('dblclick', (e) => { e.preventDefault(); this.zoomEm(e.clientX, e.clientY, 2); });
  }

  zoomBotao(tipo) {
    if (tipo === 'tudo') return this.verTudo();
    const v = this.visao, fator = tipo === 'mais' ? 1.6 : 1 / 1.6;
    const c = { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    this.irPara({ x: c.x - v.w / fator / 2, y: c.y - v.h / fator / 2, w: v.w / fator, h: v.h / fator });
  }
}
