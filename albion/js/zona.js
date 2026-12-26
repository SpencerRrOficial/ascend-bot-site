// Painel completo de uma zona: mini mapa, risco, recursos, chances de encantamento, criaturas, o que dá para
// fazer, "ideal para", bônus da cidade e zonas vizinhas. Tudo vem dos dados importados e dos textos editáveis;
// quando um dado não existe para a zona, a seção simplesmente não aparece (nada é inventado).

import { carregarMinimapas, carregarTerreno } from './dados.js';
import { desenharMinimapa, GRUPOS } from './minimapa.js';

const NS = 'http://www.w3.org/2000/svg';
// nomes dos recursos nos arquivos do jogo -> nossos códigos
const RECURSO_JOGO = { fibra: 'fiber', couro: 'hide', madeira: 'wood', minerio: 'ore', pedra: 'rock' };
const RECURSO_NOSSO = Object.fromEntries(Object.entries(RECURSO_JOGO).map(([a, b]) => [b, a]));
const FACCAO_JOGO = { swamp: 'pantano', forest: 'floresta', highland: 'terras_altas', steppe: 'estepe', mountain: 'montanha', caerleon: 'caerleon' };
const BIOMA_JOGO = { floresta: 'forest', terras_altas: 'highland', pantano: 'swamp', estepe: 'steppe', montanha: 'mountain' };

function criar(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto != null) e.textContent = texto;
  return e;
}
const pct = (v) => `${Math.round(v * 1000) / 10}%`.replace('.', ',');
const faixa = (t) => `T${t[0]}${t.length > 1 ? '–T' + t[t.length - 1] : ''}`;

// Zoom do mini mapa: roda do mouse, pinça com dois dedos, arrastar, toque duplo e botões.
// Mexe só no viewBox deste desenho pequeno, então é leve.
function ativarZoom(svg, moldura) {
  const base = svg.getAttribute('viewBox').split(' ').map(Number);
  const [bx, by, bw, bh] = base;
  let v = { x: bx, y: by, w: bw, h: bh };
  const MAX = 6;
  const aplicar = () => {
    const k = bw / v.w;
    v.x = Math.min(Math.max(v.x, bx), bx + bw - v.w);
    v.y = Math.min(Math.max(v.y, by), by + bh - v.h);
    svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    svg.style.setProperty('--mmk', k);
    svg.style.touchAction = k > 1.01 ? 'none' : 'pan-y';
    moldura.classList.toggle('zp-com-zoom', k > 1.01);
  };
  // ponto da tela -> ponto do desenho
  const ponto = (cx, cy) => {
    const r = svg.getBoundingClientRect();
    return [v.x + ((cx - r.left) / r.width) * v.w, v.y + ((cy - r.top) / r.height) * v.h];
  };
  const zoom = (fator, cx, cy) => {
    const r = svg.getBoundingClientRect();
    const [px, py] = cx == null ? [v.x + v.w / 2, v.y + v.h / 2] : ponto(cx, cy);
    const w = Math.min(bw, Math.max(bw / MAX, v.w / fator)), h = w * bh / bw;
    const fx = cx == null ? 0.5 : (cx - r.left) / r.width, fy = cy == null ? 0.5 : (cy - r.top) / r.height;
    v = { x: px - fx * w, y: py - fy * h, w, h };
    aplicar();
  };

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.002)), e.clientX, e.clientY);
  }, { passive: false });

  const dedos = new Map();
  let arrastou = false, inicio = null, ultimoToque = 0;
  const mover = (e) => {
    if (!dedos.has(e.pointerId)) return;
    const antes = [...dedos.values()];
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const agora = [...dedos.values()];
    const r = svg.getBoundingClientRect();
    if (agora.length >= 2 && antes.length >= 2) {
      const d0 = Math.hypot(antes[0].x - antes[1].x, antes[0].y - antes[1].y) || 1;
      const d1 = Math.hypot(agora[0].x - agora[1].x, agora[0].y - agora[1].y) || 1;
      zoom(d1 / d0, (agora[0].x + agora[1].x) / 2, (agora[0].y + agora[1].y) / 2);
      arrastou = true;
    } else if (agora.length === 1 && bw / v.w > 1.01) {
      const [a] = antes, [b] = agora;
      if (Math.hypot(b.x - inicio.x, b.y - inicio.y) > 4) arrastou = true;
      v.x -= ((b.x - a.x) / r.width) * v.w;
      v.y -= ((b.y - a.y) / r.height) * v.h;
      aplicar();
    }
  };
  const soltar = (e) => {
    dedos.delete(e.pointerId);
    if (!dedos.size) { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); window.removeEventListener('pointercancel', soltar); }
  };
  svg.addEventListener('pointerdown', (e) => {
    if (!dedos.size) {
      arrastou = false;
      inicio = { x: e.clientX, y: e.clientY };
      window.addEventListener('pointermove', mover);
      window.addEventListener('pointerup', soltar);
      window.addEventListener('pointercancel', soltar);
    }
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // toque duplo (celular) aproxima
    if (e.pointerType === 'touch') {
      const t = performance.now();
      if (t - ultimoToque < 300 && dedos.size === 1) { zoom(2, e.clientX, e.clientY); arrastou = true; }
      ultimoToque = t;
    }
  });
  // depois de arrastar, o "clique" no fim não abre a saída por engano
  svg.addEventListener('click', (e) => { if (arrastou) { e.stopPropagation(); e.preventDefault(); arrastou = false; } }, true);
  svg.addEventListener('dblclick', (e) => { e.preventDefault(); zoom(2, e.clientX, e.clientY); });

  const botoes = criar('div', 'zp-zoom');
  for (const [rot, nome, acao] of [['+', 'Aproximar o mini mapa', () => zoom(1.6)], ['−', 'Afastar o mini mapa', () => zoom(1 / 1.6)],
                                   ['⤢', 'Ver a zona inteira', () => { v = { x: bx, y: by, w: bw, h: bh }; aplicar(); }]]) {
    const b = criar('button', null, rot);
    b.type = 'button';
    b.setAttribute('aria-label', nome);
    b.title = nome;
    b.addEventListener('click', acao);
    botoes.append(b);
  }
  moldura.append(botoes);
  aplicar();
}

export class PainelZona {
  constructor(caixa, dados, mapa) {
    this.caixa = caixa;
    this.dados = dados;
    this.mapa = mapa;
    this.nomes = dados.nomes;
    this.textos = dados.textosZonas;
    this.cidades = new Map(dados.cidades.cidades.map((c) => [c.id, c]));
    this.escondidos = new Set();   // grupos da legenda do mini mapa que o usuário desligou
    this.vez = 0;
  }

  rotulo(grupo, valor) {
    return (this.nomes[grupo] && this.nomes[grupo][valor]) || valor;
  }

  fechar() {
    this.caixa.hidden = true;
    this.caixa.classList.remove('expandida');
    this.atual = null;
  }

  ir(id) {
    this.mapa.selecionar(id);
    this.mapa.focar(id);
  }

  mostrar(z) {
    if (!z) { this.fechar(); return; }
    const mesma = this.atual === z.id;
    this.atual = z.id;
    const vez = ++this.vez;
    const c = this.caixa;
    c.replaceChildren();
    c.append(this.topo(z));

    const corpo = criar('div', 'zp-corpo');
    corpo.append(this.secaoMinimapa(z, vez));
    for (const secao of [this.secaoRisco(z), this.secaoRecursos(z), this.secaoEncantamento(z), this.secaoBonus(z),
                         this.secaoCriaturas(z), this.secaoConteudo(z), this.secaoIdeal(z), this.secaoVizinhas(z)]) {
      if (secao) corpo.append(secao);
    }
    c.append(corpo);
    c.hidden = false;
    if (!mesma) corpo.scrollTop = 0;
  }

  secao(titulo, classe) {
    const s = criar('section', `zp-secao ${classe || ''}`);
    s.append(criar('h3', null, titulo));
    return s;
  }

  // ---------------------------------------------------------------- cabeçalho
  topo(z) {
    const topo = criar('header', 'zp-topo');
    const alca = criar('button', 'zp-alca');
    alca.type = 'button';
    alca.setAttribute('aria-label', 'Expandir ou recolher o painel');
    alca.addEventListener('click', () => {
      const exp = this.caixa.classList.toggle('expandida');
      alca.setAttribute('aria-expanded', String(exp));
    });
    alca.setAttribute('aria-expanded', 'false');

    const titulo = criar('div', 'zp-titulo');
    titulo.append(criar('h2', null, z.nome));
    const tags = criar('div', 'albion-etiquetas');
    tags.append(criar('span', `albion-etiqueta cat-${z.cat}`, this.rotulo('categorias', z.cat)));
    if (z.tier && z.cat !== 'cidade') tags.append(criar('span', 'albion-etiqueta', `Tier ${z.tier}`));
    if (z.bioma) tags.append(criar('span', 'albion-etiqueta', this.rotulo('biomas', z.bioma)));
    if (z.qualidade) tags.append(criar('span', 'albion-etiqueta', `Qualidade ${z.qualidade.slice(1)}`));
    if (z.continente) tags.append(criar('span', 'albion-etiqueta albion-etiqueta-suave', this.rotulo('continentes', z.continente)));
    if (z.dona) tags.append(criar('span', 'albion-etiqueta albion-etiqueta-suave', `Território: ${this.rotulo('faccoes', z.dona)}`));
    titulo.append(tags);

    const fechar = criar('button', 'albion-fechar', '×');
    fechar.type = 'button';
    fechar.setAttribute('aria-label', 'Fechar');
    fechar.addEventListener('click', () => this.mapa.selecionar(null));
    topo.append(alca, titulo, fechar);
    return topo;
  }

  // ---------------------------------------------------------------- mini mapa
  secaoMinimapa(z, vez) {
    const s = this.secao('Mapa da zona', 'zp-minimapa');
    const moldura = criar('div', 'zp-moldura');
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'mm-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Mini mapa de ${z.nome}`);
    const aviso = criar('p', 'zp-carregando', 'Carregando o mapa da zona…');
    moldura.append(svg, aviso);
    const legenda = criar('div', 'zp-legenda');
    s.append(moldura, legenda, criar('p', 'zp-nota', 'Desenho do Asky feito a partir das posições dos arquivos do jogo; as posições são aproximadas. Use a roda do mouse, dois dedos ou os botões para dar zoom e arraste para mover. Toque num ícone para ver o que ele é.'));
    const info = criar('div', 'zp-info');
    info.hidden = true;
    legenda.before(info);

    Promise.all([carregarMinimapas(), carregarTerreno(z.id)]).then(([todos, terreno]) => {
      if (vez !== this.vez) return;   // o usuário já abriu outra zona
      const mini = todos.zonas[z.id];
      if (!mini) { aviso.textContent = 'Esta zona não tem mapa interno nos arquivos do jogo.'; return; }
      aviso.remove();
      const contagem = desenharMinimapa(svg, z, mini, {
        nomesLugares: { ...todos.nomes, ...Object.fromEntries([...this.mapa.zonas].map(([id, zz]) => [id, zz.nome])) },
        rotulos: this.textos.pontos,
        zonas: this.mapa.zonas,
        aoTocar: (ponto) => this.mostrarPonto(info, svg, z, ponto),
        terreno,
        textosTerreno: this.dados.textosTerreno,
      });
      this.montarLegenda(legenda, svg, contagem);
      ativarZoom(svg, moldura);
    }).catch((erro) => {
      console.error(erro);
      if (vez === this.vez) aviso.textContent = 'Não foi possível carregar o mapa da zona. Tente de novo mais tarde.';
    });
    return s;
  }

  // cartão com as informações de um ícone tocado no mini mapa
  mostrarPonto(info, svg, z, ponto) {
    const { tipo, detalhe, extra, destino } = ponto;
    const nomes = this.textos.pontos, desc = this.textos.descricoes || {}, det = this.textos.detalhes || {};
    const linhas = [];
    let titulo = nomes[tipo] || tipo;
    if (tipo === 'saida') {
      const alvo = destino && this.mapa.zonas.get(destino);
      titulo = `${nomes.saida || 'Saída para'} ${alvo ? alvo.nome : ponto.nome.replace(nomes.saida || '', '').trim()}`;
      if (alvo) linhas.push(alvo.cat === 'cidade' ? 'Cidade' : `${this.rotulo('categorias', alvo.cat)} · Tier ${alvo.tier}`);
      else linhas.push('Leva a uma área que não aparece no mapa do mundo.');
    } else if (tipo === 'castelo' || tipo === 'torre') {
      if (detalhe) linhas.push(detalhe);
      if (extra && det[extra]) linhas.push(det[extra]);
    } else if (tipo === 'posto') {
      if (detalhe && det[detalhe]) linhas.push(det[detalhe]);
    } else if (tipo === 'recurso') {
      if (detalhe) linhas.push(this.rotulo('recursos', RECURSO_NOSSO[detalhe] || detalhe));
    } else if (tipo === 'recurso_estatico' && detalhe) {
      const [t, res] = detalhe.split('_');
      const nums = (t || '').replace('t', '').split('');
      const r = RECURSO_NOSSO[res === 'stone' ? 'rock' : res] || res;
      linhas.push(`${this.rotulo('recursos', r)} ${nums.length > 1 ? `T${nums[0]}–T${nums[nums.length - 1]}` : `T${nums[0]}`}`);
    } else if (tipo === 'pesca') {
      titulo = ponto.nome;
      linhas.push(detalhe);
      linhas.push('Ponto de pesca marcado nos arquivos do jogo. Os peixes dependem do tier da zona e do tipo de água.');
    } else if (tipo === 'criaturas') {
      titulo = ponto.nome;
      for (const nome of ponto.lista) linhas.push(nome);
      if (z.tier && z.cat !== 'cidade') linhas.push(`Zona tier ${z.tier}.`);
    } else if (tipo === 'acampamento') {
      titulo = ponto.nome;
      linhas.push(detalhe === 'mobcamp' ? 'Lugar onde um grupo de monstros fica parado.' : 'Lugar por onde monstros passam andando pela zona.');
      if (z.monstros) linhas.push(`Facção dos monstros da zona: ${this.rotulo('monstros', z.monstros)}`);
    } else if (tipo === 'recurso_no') {
      titulo = `Recurso: ${ponto.nome}`;
      if (detalhe) linhas.push(`Quantidade no ponto: ${detalhe}`);
      const r = RECURSO_NOSSO[extra === 'stone' ? 'rock' : extra];
      const tiers = r && z.recursos && z.recursos[r];
      if (tiers) linhas.push(`Tiers deste recurso na zona: T${tiers[0]}–T${tiers[tiers.length - 1]}`);
    } else if (tipo === 'lote') {
      titulo = ponto.nome;
      linhas.push(`Tamanho: ${detalhe}`);
      if (extra) linhas.push(`${(this.dados.textosTerreno || {}).qualidade_terreno || 'Qualidade'}: ${extra}`);
      linhas.push('Terreno da cidade onde jogadores e guildas podem construir casas e oficinas.');
    } else if (tipo === 'servico') {
      titulo = ponto.nome;
    } else if (detalhe && FACCAO_JOGO[detalhe]) {
      linhas.push(`Facção: ${this.rotulo('faccoes', FACCAO_JOGO[detalhe])}`);
    } else if (tipo === 'portal_cidade' && detalhe) {
      linhas.push(`Cidade: ${detalhe.split('_').map((p) => p[0].toUpperCase() + p.slice(1)).join(' ')}`);
    }
    if (desc[tipo] && !(tipo === 'saida' && !destino)) linhas.push(desc[tipo]);

    info.replaceChildren();
    const topo = criar('div', 'zp-info-topo');
    topo.append(criar('strong', null, titulo));
    const fechar = criar('button', 'zp-info-fechar', '×');
    fechar.type = 'button';
    fechar.setAttribute('aria-label', 'Fechar informações');
    fechar.addEventListener('click', () => { info.hidden = true; svg.querySelector('.mm-ativo')?.classList.remove('mm-ativo'); });
    topo.append(fechar);
    info.append(topo);
    linhas.forEach((l, i) => info.append(criar('p', i === linhas.length - 1 && desc[tipo] === l ? 'zp-info-desc' : null, l)));
    if (destino) {
      const ir = criar('button', 'zp-info-ir', `Ir para ${this.mapa.zonas.get(destino).nome} →`);
      ir.type = 'button';
      ir.addEventListener('click', () => this.ir(destino));
      info.append(ir);
    }
    info.hidden = false;
  }

  montarLegenda(legenda, svg, contagem) {
    const aplicar = () => {
      for (const g of GRUPOS) svg.classList.toggle(`sem-${g.chave}`, this.escondidos.has(g.chave));
    };
    for (const g of GRUPOS) {
      if (!contagem[g.chave]) continue;
      const b = criar('button', `albion-chip zp-chip-${g.chave}`);
      b.type = 'button';
      b.append(criar('span', 'zp-bolinha'), document.createTextNode(`${g.nome} `), criar('small', null, String(contagem[g.chave])));
      b.setAttribute('aria-pressed', String(!this.escondidos.has(g.chave)));
      b.addEventListener('click', () => {
        this.escondidos.has(g.chave) ? this.escondidos.delete(g.chave) : this.escondidos.add(g.chave);
        b.setAttribute('aria-pressed', String(!this.escondidos.has(g.chave)));
        aplicar();
      });
      legenda.append(b);
    }
    aplicar();
  }

  // ---------------------------------------------------------------- risco
  secaoRisco(z) {
    const r = this.textos.risco[z.cat];
    if (!r) return null;
    const s = this.secao('Risco', 'zp-risco');
    const barra = criar('div', `zp-nivel nivel-${r.nivel}`);
    barra.setAttribute('role', 'img');
    barra.setAttribute('aria-label', `Risco ${r.titulo.toLowerCase()} (${r.nivel} de 4)`);
    for (let i = 0; i < 4; i++) barra.append(criar('span', i < r.nivel ? 'cheio' : null));
    const cab = criar('div', 'zp-risco-cab');
    cab.append(barra, criar('strong', null, r.titulo));
    const lista = criar('ul', 'zp-lista');
    for (const t of [r.pvp, r.perda]) if (t) lista.append(criar('li', null, t));
    s.append(cab, lista);
    if (r.dica) s.append(criar('p', 'zp-dica', r.dica));
    return s;
  }

  // ---------------------------------------------------------------- recursos
  cidadeDeRefino(recurso) {
    const chave = RECURSO_JOGO[recurso];
    let melhor = null;
    for (const c of this.cidades.values()) {
      const v = c.bonus && c.bonus.especial && c.bonus.especial[chave];
      if (v && (!melhor || v > melhor.v)) melhor = { c, v };
    }
    return melhor;
  }

  linkZona(id, texto) {
    const b = criar('button', 'zp-link', texto);
    b.type = 'button';
    b.addEventListener('click', () => this.ir(id));
    return b;
  }

  secaoRecursos(z) {
    if (!z.recursos || !Object.keys(z.recursos).length) return null;
    const s = this.secao('Recursos', 'zp-recursos');
    const lista = criar('ul', 'zp-recursos-lista');
    for (const [r, tiers] of Object.entries(z.recursos)) {
      const li = criar('li');
      const linha = criar('div', 'zp-recurso-linha');
      linha.append(criar('span', `zp-recurso rec-${r}`, this.rotulo('recursos', r)));
      const chips = criar('span', 'zp-tiers');
      for (const t of tiers) chips.append(criar('span', `zp-tier${t >= 4 ? ' encanta' : ''}`, `T${t}`));
      linha.append(chips);
      li.append(linha);
      const ref = this.cidadeDeRefino(r);
      if (ref) {
        const p = criar('p', 'zp-refino');
        p.append(document.createTextNode(`Refino com bônus (+${pct(ref.v)}): `));
        if (this.mapa.zonas.has(ref.c.id)) p.append(this.linkZona(ref.c.id, ref.c.nome));
        else p.append(document.createTextNode(ref.c.nome));
        const dist = z.distancia_cidades && z.distancia_cidades[ref.c.id];
        if (dist != null && z.id !== ref.c.id) p.append(document.createTextNode(` · a ${dist} ${dist === 1 ? 'zona' : 'zonas'} daqui`));
        li.append(p);
      }
      lista.append(li);
    }
    s.append(lista);
    if (z.recurso_estatico && z.recurso_estatico.length) {
      const fixos = z.recurso_estatico.map((t) => {
        const [tier, res] = t.split(':');
        const nums = tier.replace('T', '').split('');
        const nome = this.rotulo('recursos', RECURSO_NOSSO[res] || res);
        return `${nome} ${nums.length > 1 ? `T${nums[0]}–T${nums[nums.length - 1]}` : `T${nums[0]}`}`;
      });
      s.append(criar('p', 'zp-dica', `Ponto de recurso fixo: ${fixos.join(', ')}.`));
    }
    return s;
  }

  // ---------------------------------------------------------------- encantamento
  secaoEncantamento(z) {
    const tabela = this.dados.encantamento[z.encantamento];
    if (!tabela || !z.recursos) return null;
    const tiers = [...new Set(Object.values(z.recursos).flat())].filter((t) => t >= 4).sort((a, b) => a - b);
    if (!tiers.length) return null;
    const s = this.secao('Chance de recurso encantado', 'zp-encantamento');
    if (this.textos.encantados) s.append(criar('p', 'zp-nota', this.textos.encantados));
    const t = criar('table', 'zp-tabela');
    const cab = criar('tr');
    for (const h of ['Tier', 'Comum', '.1', '.2', '.3']) cab.append(criar('th', null, h));
    const thead = criar('thead');
    thead.append(cab);
    const tbody = criar('tbody');
    for (const tier of tiers) {
      const v = tabela[String(tier)] || tabela.demais;
      if (!v) continue;
      const tr = criar('tr');
      tr.append(criar('th', null, `T${tier}`));
      v.forEach((n, i) => tr.append(criar('td', i ? `enc-${i}` : null, `${String(n).replace('.', ',')}%`)));
      tbody.append(tr);
    }
    t.append(thead, tbody);
    s.append(t);
    return s;
  }

  // ---------------------------------------------------------------- bônus (cidades e refúgios na zona preta)
  listaBonus(especial) {
    const ul = criar('ul', 'zp-bonus');
    Object.entries(especial).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => {
      const li = criar('li');
      li.append(criar('span', null, this.rotulo('itens_bonus', k)), criar('strong', null, `+${pct(v)}`));
      ul.append(li);
    });
    return ul;
  }

  secaoBonus(z) {
    if (z.bonus) {
      const s = this.secao('Bônus da cidade', 'zp-bonus-secao');
      const geral = criar('div', 'zp-bonus-geral');
      geral.append(this.numero('Refino', `+${pct(z.bonus.refino)}`), this.numero('Fabricação', `+${pct(z.bonus.fabricacao)}`));
      s.append(geral);
      if (z.bonus.especial && Object.keys(z.bonus.especial).length) {
        s.append(criar('p', 'zp-nota', 'Bônus extra desta cidade para:'), this.listaBonus(z.bonus.especial));
      }
      return s;
    }
    const preta = this.dados.cidades.bonus_zona_preta;
    const b = z.cat === 'preta' && z.qualidade && preta && preta[BIOMA_JOGO[z.bioma]] && preta[BIOMA_JOGO[z.bioma]][z.qualidade];
    if (!b) return null;
    const s = this.secao('Bônus de refúgio nesta zona', 'zp-bonus-secao');
    s.append(criar('p', 'zp-nota', 'Valores dos arquivos do jogo para refúgios (hideouts) construídos em zonas deste bioma e qualidade.'));
    const geral = criar('div', 'zp-bonus-geral');
    geral.append(this.numero('Refino', `+${pct(b.refino)}`));
    if (b.fabricacao) geral.append(this.numero('Fabricação', `+${pct(b.fabricacao)}`));
    s.append(geral);
    if (b.especial && Object.keys(b.especial).length) s.append(this.listaBonus(b.especial));
    return s;
  }

  numero(rotulo, valor) {
    const d = criar('div', 'zp-numero');
    d.append(criar('strong', null, valor), criar('span', null, rotulo));
    return d;
  }

  // ---------------------------------------------------------------- criaturas
  secaoCriaturas(z) {
    const cr = z.criaturas || {};
    if (!z.monstros && !cr.acampamentos && !cr.errantes) return null;
    const s = this.secao('Criaturas', 'zp-criaturas');
    const geral = criar('div', 'zp-bonus-geral');
    if (z.monstros) geral.append(this.numero('Facção dos monstros', this.rotulo('monstros', z.monstros)));
    if (cr.acampamentos) geral.append(this.numero('Acampamentos', String(cr.acampamentos)));
    if (cr.errantes) geral.append(this.numero('Grupos errantes', String(cr.errantes)));
    s.append(geral);
    return s;
  }

  // ---------------------------------------------------------------- o que tem aqui
  secaoConteudo(z) {
    const p = this.textos.pontos;
    const itens = [];
    const d = z.dungeons || {};
    if (d.grupo) itens.push([p.dungeon_grupo, d.grupo]);
    if (d.solo) itens.push([p.dungeon_solo, d.solo]);
    for (const [k, n] of Object.entries(z.locais || {})) itens.push([p[k] || k, n]);
    const rt = ((this.dados.resumoTerreno || {}).zonas || {})[z.id];
    if (rt && rt.pesca_doce + rt.pesca_mar) {
      const agua = rt.pesca_mar && rt.pesca_doce ? 'água doce e mar' : rt.pesca_mar ? 'mar' : 'água doce';
      itens.push([`Pontos de pesca (${agua})`, rt.pesca_doce + rt.pesca_mar]);
      if (rt.cardumes) itens.push(['Cardumes', rt.cardumes]);
    }
    if (rt && rt.grupos_criaturas) itens.push(['Grupos de criaturas marcados', rt.grupos_criaturas]);
    if (rt && rt.terrenos) itens.push(['Terrenos para construção', rt.terrenos]);
    const terr = (z.territorios || []).map((t) => `${this.rotulo('tipos_territorio', t.tipo)}: ${t.nome}`);
    if (!itens.length && !terr.length) return null;
    const s = this.secao('O que tem aqui', 'zp-conteudo');
    if (itens.length) {
      const ul = criar('ul', 'zp-bonus');
      for (const [nome, n] of itens) {
        const li = criar('li');
        li.append(criar('span', null, nome), criar('strong', null, n > 1 ? `×${n}` : ''));
        ul.append(li);
      }
      s.append(ul);
    }
    if (terr.length) {
      const ul = criar('ul', 'zp-lista');
      terr.forEach((t) => ul.append(criar('li', null, t)));
      s.append(ul);
    }
    return s;
  }

  // ---------------------------------------------------------------- ideal para (regras simples, sem IA)
  secaoIdeal(z) {
    const ideal = this.textos.ideal;
    const chips = [];   // [texto, motivo]
    const cont = ideal.conteudo;
    if (cont[z.cat]) chips.push([cont[z.cat], this.rotulo('categorias', z.cat)]);
    for (const [r, tiers] of Object.entries(z.recursos || {})) {
      const prof = ideal.recursos[r];
      if (prof) chips.push([prof[0], `${this.rotulo('recursos', r)} ${faixa(tiers)}`]);
    }
    const ref = Object.keys(ideal.recursos).filter((r) => z.bonus && z.bonus.especial && z.bonus.especial[RECURSO_JOGO[r]] >= 0.4);
    for (const r of ref) chips.push([ideal.recursos[r][1], `bônus de +${pct(z.bonus.especial[RECURSO_JOGO[r]])} nesta cidade`]);
    // nas cidades: profissões de refino, fabricação e outras com bônus aqui
    const esp = (z.bonus && z.bonus.especial) || {};
    for (const p of (this.textos.profissoes || {}).lista || []) {
      if (!p.bonus || p.bonus.every((k) => !(esp[k] > 0)) || ref.length && p.grupo === 'Refino') continue;
      const maior = Math.max(...p.bonus.map((k) => esp[k] || 0));
      chips.push([p.nome.split(' (')[0], `bônus de até +${pct(maior)} aqui`]);
    }
    const d = z.dungeons || {};
    if (d.grupo) chips.push([cont.dungeon_grupo, `${d.grupo} na zona`]);
    if (d.solo) chips.push([cont.dungeon_solo, `${d.solo} na zona`]);
    const tipos = new Set((z.territorios || []).map((t) => t.tipo));
    if (tipos.has('CASTLE')) chips.push([cont.castelo, 'tem castelo']);
    if (tipos.has('WATCHTOWER')) chips.push([cont.torre, 'tem torre de vigia']);
    if (z.cat !== 'cidade' && z.tier >= 7) chips.push([cont.tier_alto, `tier ${z.tier}`]);
    const rt = ((this.dados.resumoTerreno || {}).zonas || {})[z.id];
    if (rt && rt.pesca_doce + rt.pesca_mar >= 20) chips.push(['Pescador', `${rt.pesca_doce + rt.pesca_mar} pontos de pesca`]);
    if (!chips.length) return null;
    const s = this.secao('Ideal para', 'zp-ideal');
    const caixa = criar('div', 'zp-ideal-chips');
    for (const [texto, motivo] of chips) {
      const c = criar('span', 'zp-ideal-chip');
      c.append(criar('strong', null, texto), criar('small', null, motivo));
      caixa.append(c);
    }
    s.append(caixa);
    return s;
  }

  // ---------------------------------------------------------------- vizinhas
  secaoVizinhas(z) {
    const viz = z.vizinhas.map((id) => this.mapa.zonas.get(id)).filter(Boolean)
      .sort((a, b) => a.nome.localeCompare(b.nome));
    if (!viz.length) return null;
    const s = this.secao(`Zonas ligadas (${viz.length})`, 'zp-vizinhas');
    const ul = criar('ul', 'zp-vizinhas-lista');
    for (const v of viz) {
      const li = criar('li');
      const b = criar('button', 'zp-vizinha');
      b.type = 'button';
      b.append(criar('span', `albion-ponto cat-${v.cat}`), criar('span', null, v.nome),
               criar('small', null, v.cat === 'cidade' ? 'Cidade' : `T${v.tier}`));
      b.addEventListener('click', () => this.ir(v.id));
      li.append(b);
      ul.append(li);
    }
    s.append(ul);
    return s;
  }
}
