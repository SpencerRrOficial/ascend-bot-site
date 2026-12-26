// Seção Albion: liga os dados, o mapa, a busca, os filtros, a ficha da zona e a lista de Avalon.
// Tudo roda só nesta página: um erro aqui não afeta o resto do site, o painel nem o bot.

import { carregar, normalizar } from './dados.js';
import { Mapa } from './mapa.js';

const $ = (sel) => document.querySelector(sel);

function criar(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto != null) e.textContent = texto;
  return e;
}

const MOBILE = window.matchMedia('(max-width: 899px)');

// ------------------------------------------------------------ inicialização

async function iniciar() {
  let dados;
  try {
    dados = await carregar();
  } catch (erro) {
    console.error(erro);
    $('#carregando').textContent = 'Não foi possível carregar os dados do mapa. Tente recarregar a página.';
    $('#data-dados').textContent = 'Dados do jogo: indisponíveis no momento.';
    return;
  }
  const { meta, zonas, nomes } = dados;
  $('#carregando').hidden = true;

  const mapa = new Mapa($('#mapa'), zonas, { aoSelecionar: (z) => mostrarFicha(z, nomes, mapa) });
  requestAnimationFrame(() => mapa.verTudo(false));

  montarFiltros(zonas, dados, mapa);
  montarBusca(zonas, nomes, mapa);
  montarAvalon(dados);
  montarRodape(meta);
  montarGavetas();

  // Cores do mapa: Terreno (bioma) ou Perigo (PvP). A escolha fica salva neste aparelho.
  const botoesModo = document.querySelectorAll('[data-modo]');
  const usarModo = (nome) => {
    mapa.modo(nome);
    $('#area-mapa').classList.toggle('modo-perigo-ativo', nome === 'perigo');
    botoesModo.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === nome)));
    try { localStorage.setItem('albion-modo', nome); } catch (e) { /* navegador sem armazenamento */ }
  };
  botoesModo.forEach((b) => b.addEventListener('click', () => usarModo(b.dataset.modo)));
  let salvo = null;
  try { salvo = localStorage.getItem('albion-modo'); } catch (e) { /* idem */ }
  usarModo(salvo === 'perigo' ? 'perigo' : 'terreno');

  document.querySelectorAll('[data-zoom]').forEach((b) =>
    b.addEventListener('click', () => mapa.zoomBotao(b.dataset.zoom)));

  // Link direto para uma zona: /albion/?zona=0201
  const inicial = new URLSearchParams(location.search).get('zona');
  if (inicial && mapa.zonas.has(inicial)) {
    requestAnimationFrame(() => { mapa.selecionar(inicial); mapa.focar(inicial, false); });
  }
}

// ------------------------------------------------------------ ficha da zona (resumo; o painel completo é a etapa c)

function rotulo(grupo, nomes, valor) {
  return (nomes[grupo] && nomes[grupo][valor]) || valor;
}

function mostrarFicha(z, nomes, mapa) {
  const ficha = $('#ficha');
  const url = new URL(location.href);
  if (!z) {
    ficha.hidden = true;
    url.searchParams.delete('zona');
    history.replaceState(null, '', url);
    return;
  }
  url.searchParams.set('zona', z.id);
  history.replaceState(null, '', url);

  ficha.replaceChildren();
  const topo = criar('div', 'albion-ficha-topo');
  const titulo = criar('div');
  titulo.append(criar('h2', null, z.nome));
  const etiquetas = criar('div', 'albion-etiquetas');
  etiquetas.append(criar('span', `albion-etiqueta cat-${z.cat}`, rotulo('categorias', nomes, z.cat)));
  if (z.tier && z.cat !== 'cidade') etiquetas.append(criar('span', 'albion-etiqueta', `Tier ${z.tier}`));
  if (z.bioma) etiquetas.append(criar('span', 'albion-etiqueta', rotulo('biomas', nomes, z.bioma)));
  if (z.qualidade) etiquetas.append(criar('span', 'albion-etiqueta', `Qualidade ${z.qualidade.slice(1)}`));
  titulo.append(etiquetas);
  const fechar = criar('button', 'albion-fechar', '×');
  fechar.type = 'button';
  fechar.setAttribute('aria-label', 'Fechar');
  fechar.addEventListener('click', () => mapa.selecionar(null));
  topo.append(titulo, fechar);
  ficha.append(topo);

  const linhas = criar('dl', 'albion-ficha-linhas');
  const linha = (rot, valor) => { if (!valor) return; linhas.append(criar('dt', null, rot), criar('dd', null, valor)); };
  linha('Região', rotulo('continentes', nomes, z.continente));
  if (z.recursos) {
    linha('Recursos', Object.entries(z.recursos)
      .map(([r, t]) => `${rotulo('recursos', nomes, r)} T${t[0]}${t.length > 1 ? '–T' + t[t.length - 1] : ''}`).join(' · '));
  }
  linha('Monstros', z.monstros && rotulo('monstros', nomes, z.monstros));
  linha('Território de', z.dona && rotulo('faccoes', nomes, z.dona));
  linha('Vizinhas', z.vizinhas.map((v) => mapa.zonas.get(v)?.nome).filter(Boolean).join(', '));
  ficha.append(linhas);
  ficha.hidden = false;
}

// ------------------------------------------------------------ filtros

function montarFiltros(zonas, dados, mapa) {
  const { nomes, faccoes } = dados;
  const unicos = (lista) => [...new Set(lista.filter((v) => v != null))];
  const grupos = [
    { chave: 'cat', titulo: 'Tipo de zona', opcoes: ['azul', 'amarela', 'vermelha', 'preta', 'cidade'],
      nome: (v) => rotulo('categorias', nomes, v), valor: (z) => z.cat },
    { chave: 'tier', titulo: 'Tier', opcoes: unicos(zonas.filter((z) => z.cat !== 'cidade').map((z) => z.tier)).sort((a, b) => a - b),
      nome: (v) => `T${v}`, valor: (z) => z.tier },
    { chave: 'bioma', titulo: 'Bioma', opcoes: unicos(zonas.map((z) => z.bioma)),
      nome: (v) => rotulo('biomas', nomes, v), valor: (z) => z.bioma },
    { chave: 'recurso', titulo: 'Recurso', opcoes: Object.keys(nomes.recursos),
      nome: (v) => rotulo('recursos', nomes, v), teste: (z, sel) => [...sel].some((r) => z.recursos && z.recursos[r]) },
    { chave: 'dona', titulo: 'Facção dona do território', opcoes: faccoes.map((f) => f.id),
      nome: (v) => rotulo('faccoes', nomes, v), valor: (z) => z.dona },
  ];
  const escolhidos = Object.fromEntries(grupos.map((g) => [g.chave, new Set()]));
  const caixa = $('#grupos-filtro');

  for (const g of grupos) {
    const bloco = criar('fieldset', 'albion-grupo');
    bloco.append(criar('legend', null, g.titulo));
    const chips = criar('div', 'albion-chips');
    for (const op of g.opcoes) {
      const b = criar('button', `albion-chip ${g.chave === 'cat' ? 'cat-' + op : ''}`, g.nome(op));
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        const sel = escolhidos[g.chave];
        sel.has(op) ? sel.delete(op) : sel.add(op);
        b.setAttribute('aria-pressed', String(sel.has(op)));
        aplicar();
      });
      chips.append(b);
    }
    bloco.append(chips);
    caixa.append(bloco);
  }

  function passa(z) {
    return grupos.every((g) => {
      const sel = escolhidos[g.chave];
      if (!sel.size) return true;
      return g.teste ? g.teste(z, sel) : sel.has(g.valor(z));
    });
  }

  function aplicar() {
    const visiveis = mapa.filtrar(passa);
    const ativos = Object.values(escolhidos).reduce((n, s) => n + s.size, 0);
    $('#total-visiveis').textContent = `${visiveis} de ${zonas.length} zonas`;
    const contador = $('#contador-filtros');
    contador.hidden = !ativos;
    contador.textContent = ativos;
  }

  $('#limpar-filtros').addEventListener('click', () => {
    Object.values(escolhidos).forEach((s) => s.clear());
    caixa.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    aplicar();
  });
  aplicar();
}

// ------------------------------------------------------------ busca

function montarBusca(zonas, nomes, mapa) {
  const campo = $('#busca'), lista = $('#resultados');
  const indice = zonas.map((z) => ({ z, chave: normalizar(z.nome) }));
  let atuais = [], ativo = -1;

  function fechar() { lista.hidden = true; campo.setAttribute('aria-expanded', 'false'); ativo = -1; }

  function escolher(z) {
    fechar();
    campo.value = z.nome;
    campo.blur();
    mapa.selecionar(z.id);
    mapa.focar(z.id);
  }

  function marcar(i) {
    ativo = i;
    [...lista.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    if (lista.children[i]) campo.setAttribute('aria-activedescendant', lista.children[i].id);
  }

  campo.addEventListener('input', () => {
    const q = normalizar(campo.value);
    if (q.length < 2) { fechar(); return; }
    atuais = indice.filter((i) => i.chave.includes(q))
      .sort((a, b) => (a.chave.startsWith(q) ? 0 : 1) - (b.chave.startsWith(q) ? 0 : 1) || a.chave.localeCompare(b.chave))
      .slice(0, 8).map((i) => i.z);
    lista.replaceChildren();
    if (!atuais.length) {
      lista.append(criar('li', 'albion-vazio', 'Nenhuma zona com esse nome.'));
    }
    atuais.forEach((z, i) => {
      const li = criar('li');
      li.id = `resultado-${i}`;
      li.setAttribute('role', 'option');
      li.append(criar('span', `albion-ponto cat-${z.cat}`), criar('span', null, z.nome),
                criar('small', null, z.cat === 'cidade' ? 'Cidade' : `T${z.tier} · ${rotulo('categorias', nomes, z.cat)}`));
      li.addEventListener('pointerdown', (e) => { e.preventDefault(); escolher(z); });
      lista.append(li);
    });
    lista.hidden = false;
    campo.setAttribute('aria-expanded', 'true');
    marcar(-1);
  });

  campo.addEventListener('keydown', (e) => {
    if (lista.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); marcar(Math.min(ativo + 1, atuais.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(Math.max(ativo - 1, 0)); }
    else if (e.key === 'Enter' && atuais.length) { e.preventDefault(); escolher(atuais[Math.max(ativo, 0)]); }
    else if (e.key === 'Escape') fechar();
  });
  campo.addEventListener('blur', () => setTimeout(fechar, 120));
}

// ------------------------------------------------------------ Avalon (lista, sem lugar fixo no mapa)

function montarAvalon({ avalon, nomes }) {
  const lista = $('#lista-avalon'), campo = $('#busca-avalon'), tiers = new Set();
  const caixaTiers = $('#tiers-avalon');
  for (const t of [...new Set(avalon.map((a) => a.tier))].sort((a, b) => a - b)) {
    const b = criar('button', 'albion-chip', `T${t}`);
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      tiers.has(t) ? tiers.delete(t) : tiers.add(t);
      b.setAttribute('aria-pressed', String(tiers.has(t)));
      desenhar();
    });
    caixaTiers.append(b);
  }
  function desenhar() {
    const q = normalizar(campo.value);
    const filtradas = avalon.filter((a) => (!tiers.size || tiers.has(a.tier)) && (!q || normalizar(a.nome).includes(q)))
      .sort((a, b) => a.tier - b.tier || a.nome.localeCompare(b.nome));
    $('#total-avalon').textContent = `${filtradas.length} de ${avalon.length} estradas`;
    const itens = filtradas.slice(0, 150).map((a) => {
      const li = criar('li');
      li.append(criar('strong', null, a.nome), criar('span', 'albion-etiqueta', `T${a.tier}`),
                criar('small', null, rotulo('tipos_avalon', nomes, a.tipo)));
      return li;
    });
    if (filtradas.length > 150) itens.push(criar('li', 'albion-suave', `…e mais ${filtradas.length - 150}. Use a busca para achar uma estrada.`));
    lista.replaceChildren(...itens);
  }
  campo.addEventListener('input', desenhar);
  desenhar();
}

// ------------------------------------------------------------ rodapé com a data dos dados

function montarRodape(meta) {
  const data = (iso) => iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : 'data desconhecida';
  $('#data-dados').textContent = `Dados do jogo de ${data(meta.fonte && meta.fonte.data)} · importados em ${data(meta.gerado_em)}`;
  if (meta.a_confirmar && meta.a_confirmar.length) {
    const det = $('#a-confirmar');
    det.querySelector('ul').replaceChildren(...meta.a_confirmar.map((t) => criar('li', null, t)));
    det.hidden = false;
  }
}

// ------------------------------------------------------------ gavetas (filtros e Avalon) no celular

function montarGavetas() {
  const abrir = (id, botao) => {
    const painel = document.getElementById(id);
    const aberto = !painel.classList.contains('aberta');
    document.querySelectorAll('.aberta').forEach((p) => { if (p !== painel) fecharPainel(p.id); });
    painel.classList.toggle('aberta', aberto);
    if (id === 'avalon') painel.hidden = !aberto;
    botao.setAttribute('aria-expanded', String(aberto));
  };
  const fecharPainel = (id) => {
    const painel = document.getElementById(id);
    painel.classList.remove('aberta');
    if (id === 'avalon') painel.hidden = true;
    document.querySelector(`[aria-controls="${id}"]`)?.setAttribute('aria-expanded', 'false');
  };
  $('#abrir-filtros').addEventListener('click', (e) => abrir('filtros', e.currentTarget));
  $('#abrir-avalon').addEventListener('click', (e) => abrir('avalon', e.currentTarget));
  document.querySelectorAll('[data-fechar]').forEach((b) => b.addEventListener('click', () => fecharPainel(b.dataset.fechar)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll('.aberta').forEach((p) => fecharPainel(p.id));
  });
  MOBILE.addEventListener('change', () => fecharPainel('filtros'));
}

iniciar();
