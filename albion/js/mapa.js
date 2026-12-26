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
    new ResizeObserver(() => { this.terminarGesto(); this.aplicar(); }).observe(svg);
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
    const aguaRasa = el('path', { d: todas, class: 'agua-rasa', ...sem });
    const areia = el('path', { d: todas, class: 'areia', ...sem });

    const camadaZonas = el('g', { class: 'zonas' });
    const rotulos = el('g', { class: 'rotulos', ...sem });

    // Paisagem ilustrada (árvores, montanhas, campos...) e estradas: um caminho por tipo de desenho.
    const { caminhos, pontos } = desenharPaisagem(zonas);
    const paisagem = el('g', { class: 'paisagem', ...sem });
    for (const [classe, d] of Object.entries(caminhos)) {
      if (d) paisagem.append(el('path', { d, class: `p-${classe}`,  }));
    }
    // Castelos, torres, dungeons e portais: cada um é um elemento, para mostrar o nome ao passar o mouse.
    const camadaPontos = el('g', { class: 'pontos' });
    this.pontosDaZona = new Map();
    for (const p of pontos) {
      const icone = el('path', { d: p.d, transform: p.transform, class: `ponto ponto-${p.t}`, 'data-id': p.zona.id });
      const titulo = el('title');
      titulo.textContent = p.t === 'cidade' ? p.zona.nome : `${NOMES_PONTOS[p.t]}${p.nome ? ': ' + p.nome : ''} · ${p.zona.nome}`;
      icone.append(titulo);
      camadaPontos.append(icone);
      if (!this.pontosDaZona.has(p.zona.id)) this.pontosDaZona.set(p.zona.id, []);
      this.pontosDaZona.get(p.zona.id).push(icone);
    }

    this.elementos = new Map();
    this.formas = new Map();
    this.rotulosDaZona = new Map();
    for (const z of zonas) {
      this.formas.set(z.id, caminho(z.forma));
      const p = el('path', { d: caminho(z.forma), class: `zona cat-${z.cat} bioma-${z.bioma || 'nenhum'}`, 'data-id': z.id });
      const titulo = el('title');
      titulo.textContent = z.nome;
      p.append(titulo);
      camadaZonas.append(p);
      this.elementos.set(z.id, p);

      const nome = el('text', { x: z.x, y: -z.y, class: `rotulo ${z.cat === 'cidade' ? 'rotulo-cidade' : ''}` });
      nome.textContent = z.nome;
      rotulos.append(nome);
      this.rotulosDaZona.set(z.id, [nome]);
      if (z.tier && z.cat !== 'cidade') {
        const t = el('text', { x: z.x, y: -z.y, dy: '1.25em', class: 'rotulo-tier' });
        t.textContent = `T${z.tier}`;
        rotulos.append(t);
        this.rotulosDaZona.get(z.id).push(t);
      }
    }
    this.camada = el('g');
    // Filtro: um véu escuro por cima das zonas que não passam e um contorno dourado nas que passam
    // (dois caminhos só, refeitos a cada mudança de filtro).
    this.veu = el('path', { d: '', class: 'veu', ...sem });
    this.destaque = el('path', { d: '', class: 'destaque', ...sem });
    this.camada.append(oceano, oceanoOndas, aguaRasa, areia, camadaZonas, paisagem, this.veu, this.destaque, camadaPontos, rotulos);
    this.svg.replaceChildren(defs, this.camada);
  }

  /** 'terreno' (cores do bioma + borda de perigo) ou 'perigo' (só as cores de PvP). */
  modo(nome) {
    this.svg.classList.toggle('modo-perigo', nome === 'perigo');
  }

  // ------------------------------------------------------------ visão (viewBox)
  //
  // Durante um gesto (arrastar, pinça, roda) o mapa NÃO é redesenhado: o navegador só desliza e aumenta a imagem
  // já pronta (transform, feito pela placa de vídeo). Quando o gesto acaba, a visão nova vira o viewBox e o mapa é
  // redesenhado uma vez, nítido. É assim que os mapas da internet ficam lisos no celular.

  tela() {
    return { w: this.svg.clientWidth || 1, h: this.svg.clientHeight || 1 };
  }

  /** Deixa a visão com a mesma proporção da tela (sem faixas sobrando), mantendo o centro. */
  proporcao(v) {
    const { w: W, h: H } = this.tela();
    const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    let w = v.w, h = v.h;
    if (w / h < W / H) w = h * W / H; else h = w * H / W;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  aplicar() {
    if (!this.visao) return;
    const v = this.visao = this.proporcao(this.visao);
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    const unidade = v.w / this.tela().w;   // unidades do mapa por pixel de tela
    this.svg.style.setProperty('--u', unidade);
    // rótulos aparecem conforme o tamanho de uma zona na tela (uma zona tem uns 20 de diâmetro no mapa)
    const zonaNaTela = 20 / unidade;
    this.svg.classList.toggle('zoom-medio', zonaNaTela >= 34);
    this.svg.classList.toggle('zoom-perto', zonaNaTela >= 74);
  }

  escala(v) {
    const L = this.limites;
    return Math.max(v.w / L.w, v.h / L.h);
  }

  limitesEscala() {
    return [1 / ZOOM_MAX, this.folgaTela() / ZOOM_MIN];
  }

  limitar(v) {
    // escala = quanto do mapa cabe na visão (1 = o mapa inteiro, no lado que mais aperta)
    const L = this.limites;
    const escala = this.escala(v);
    const [min, max] = this.limitesEscala();
    const f = Math.min(Math.max(escala, min), max) / escala;
    const w = v.w * f, h = v.h * f;
    const cx = Math.min(Math.max(v.x + v.w / 2, L.x), L.x + L.w);
    const cy = Math.min(Math.max(v.y + v.h / 2, L.y), L.y + L.h);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  /** Em telas com proporção diferente do mapa, a visão "mapa inteiro" sobra de um lado: aceita essa folga. */
  folgaTela() {
    const L = this.limites, { w, h } = this.tela();
    const tela = w / h, mapa = L.w / L.h;
    return Math.max(tela / mapa, mapa / tela);
  }

  // ---- gesto: transform temporário

  /** Para uma animação em andamento, ficando onde ela estava (o usuário mexeu no meio dela). */
  interromper() {
    if (!this.irParaAtual) return;
    this.irParaAtual = null;
    cancelAnimationFrame(this.animacao);
    this.terminarGesto();
  }

  comecarGesto() {
    this.interromper();
    if (this.gesto) return;
    const r = this.svg.getBoundingClientRect();
    this.gesto = { k: 1, tx: 0, ty: 0, esq: r.left, topo: r.top };
    this.svg.classList.add('mexendo');
  }

  desenharGesto() {
    if (this.quadro) return;
    this.quadro = requestAnimationFrame(() => {
      this.quadro = 0;
      const g = this.gesto;
      if (g) this.svg.style.transform = `translate(${g.tx}px, ${g.ty}px) scale(${g.k})`;
    });
  }

  gestoZoom(cx, cy, fator) {
    this.comecarGesto();
    const g = this.gesto;
    const [min, max] = this.limitesEscala();
    const atual = this.escala(this.visao) / g.k;
    fator = atual / Math.min(Math.max(atual / fator, min), max);
    const lx = cx - g.esq, ly = cy - g.topo;
    g.tx = fator * (g.tx - lx) + lx;
    g.ty = fator * (g.ty - ly) + ly;
    g.k *= fator;
    this.desenharGesto();
  }

  gestoMover(dx, dy) {
    this.comecarGesto();
    this.gesto.tx += dx;
    this.gesto.ty += dy;
    this.desenharGesto();
  }

  terminarGesto() {
    const g = this.gesto;
    if (!g) return;
    this.gesto = null;
    cancelAnimationFrame(this.quadro);
    this.quadro = 0;
    const v = this.visao, s = this.tela().w / v.w;   // pixels por unidade
    this.visao = this.limitar({ x: v.x - g.tx / g.k / s, y: v.y - g.ty / g.k / s, w: v.w / g.k, h: v.h / g.k });
    this.svg.style.transform = '';
    this.svg.classList.remove('mexendo');
    this.aplicar();
  }

  /** Vai até uma visão, com animação feita também por transform (leve) e um redesenho só no fim. */
  irPara(alvo, animar = true) {
    this.interromper();
    this.terminarGesto();
    alvo = this.limitar(this.proporcao(alvo));
    if (!animar || semAnimacao() || !this.visao) { this.visao = alvo; this.aplicar(); return; }
    const v = this.visao, s = this.tela().w / v.w;
    const kFim = v.w / alvo.w, txFim = -kFim * (alvo.x - v.x) * s, tyFim = -kFim * (alvo.y - v.y) * s;
    const t0 = performance.now(), duracao = 380;
    this.comecarGesto();
    const passo = (agora) => {
      const t = Math.min(1, (agora - t0) / duracao), e = 1 - Math.pow(1 - t, 3);
      const k = Math.exp(Math.log(kFim) * e);           // zoom em ritmo constante
      const g = this.gesto;
      if (!g) return;
      // mantém a trajetória coerente: interpola o ponto do mapa que fica no canto da tela
      const frac = Math.abs(kFim - 1) < 1e-3 ? e : (k - 1) / (kFim - 1);
      g.k = k; g.tx = txFim * frac; g.ty = tyFim * frac;
      this.svg.style.transform = `translate(${g.tx}px, ${g.ty}px) scale(${g.k})`;
      if (t < 1) this.animacao = requestAnimationFrame(passo);
      else concluir();
    };
    // conclui mesmo se o navegador pausar os quadros (aba em segundo plano)
    const concluir = () => {
      if (this.irParaAtual !== concluir) return;
      this.irParaAtual = null;
      cancelAnimationFrame(this.animacao);
      this.gesto = null; this.svg.style.transform = ''; this.svg.classList.remove('mexendo');
      this.visao = alvo; this.aplicar();
    };
    this.irParaAtual = concluir;
    setTimeout(concluir, duracao + 120);
    this.animacao = requestAnimationFrame(passo);
  }

  verTudo(animar = true) {
    const L = this.limites;
    this.irPara({ x: L.x, y: L.y, w: L.w, h: L.h }, animar);
  }

  focar(id, animar = true) {
    const z = this.zonas.get(id);
    if (!z) return;
    const { w: largura, h: altura } = this.tela();
    const w = this.limites.w / 5, h = w * altura / largura;
    // o painel da zona cobre a parte de baixo (celular) ou a direita (computador): a zona fica na parte livre
    const computador = window.innerWidth >= 900;
    const desloca = computador ? 0 : h * 0.24;
    const lado = computador ? Math.min(237, largura * 0.3) * w / largura : 0;
    this.irPara({ x: z.x - w / 2 + lado, y: -z.y - h / 2 + desloca, w, h }, animar);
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

  /** Escurece as zonas que não passam no filtro e destaca as que passam. */
  filtrar(teste) {
    let visiveis = 0;
    const apagadas = [], acesas = [];
    for (const [id, p] of this.elementos) {
      const passa = teste(this.zonas.get(id));
      p.classList.toggle('apagada', !passa);
      for (const icone of this.pontosDaZona.get(id) || []) icone.classList.toggle('apagada', !passa);
      for (const r of this.rotulosDaZona.get(id) || []) r.classList.toggle('apagada', !passa);
      (passa ? acesas : apagadas).push(this.formas.get(id));
      if (passa) visiveis++;
    }
    const filtrando = visiveis < this.elementos.size;
    this.svg.classList.toggle('filtrando', filtrando);
    this.veu.setAttribute('d', filtrando ? apagadas.join('') : '');
    this.destaque.setAttribute('d', filtrando ? acesas.join('') : '');
    return visiveis;
  }

  // ------------------------------------------------------------ eventos

  ouvir() {
    const svg = this.svg;
    let fimRoda = 0;
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.gestoZoom(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018)));
      clearTimeout(fimRoda);
      fimRoda = setTimeout(() => this.terminarGesto(), 160);
    }, { passive: false });

    svg.addEventListener('pointerdown', (e) => {
      try { svg.setPointerCapture(e.pointerId); } catch (erro) { /* ponteiro já solto */ }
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
        if (!this.toque) this.gestoMover(atual.x - anterior.x, atual.y - anterior.y);
      } else if (this.ponteiros.size === 2) {
        const [outro] = [...this.ponteiros].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
        const dAntes = Math.hypot(anterior.x - outro.x, anterior.y - outro.y);
        const dAgora = Math.hypot(atual.x - outro.x, atual.y - outro.y);
        const meioAntes = { x: (anterior.x + outro.x) / 2, y: (anterior.y + outro.y) / 2 };
        const meioAgora = { x: (atual.x + outro.x) / 2, y: (atual.y + outro.y) / 2 };
        if (dAntes > 0) this.gestoZoom(meioAntes.x, meioAntes.y, dAgora / dAntes);
        this.gestoMover(meioAgora.x - meioAntes.x, meioAgora.y - meioAntes.y);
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
      if (!this.ponteiros.size) this.terminarGesto();
    };
    svg.addEventListener('pointerup', soltar);
    svg.addEventListener('pointercancel', soltar);

    svg.addEventListener('dblclick', (e) => {
      e.preventDefault();
      const v = this.visao, r = svg.getBoundingClientRect(), s = this.tela().w / v.w;
      const mx = v.x + (e.clientX - r.left) / s, my = v.y + (e.clientY - r.top) / s;
      this.irPara({ x: mx - (mx - v.x) / 2, y: my - (my - v.y) / 2, w: v.w / 2, h: v.h / 2 });
    });
  }

  zoomBotao(tipo) {
    if (tipo === 'tudo') return this.verTudo();
    const v = this.visao, fator = tipo === 'mais' ? 1.6 : 1 / 1.6;
    const c = { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    this.irPara({ x: c.x - v.w / fator / 2, y: c.y - v.h / fator / 2, w: v.w / fator, h: v.h / fator });
  }
}
