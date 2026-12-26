// Seção Albion: liga os dados, o mapa, a busca, os filtros, a ficha da zona e a lista de Avalon.
// Tudo roda só nesta página: um erro aqui não afeta o resto do site, o painel nem o bot.

import { carregar, normalizar } from './dados.js';
import { Mapa } from './mapa.js';
import { PainelZona } from './zona.js';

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

  let painel = null;
  const mapa = new Mapa($('#mapa'), zonas, { aoSelecionar: (z) => mostrarFicha(z, painel) });
  painel = new PainelZona($('#ficha'), dados, mapa);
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

// ------------------------------------------------------------ painel da zona (zona.js) + link direto

function rotulo(grupo, nomes, valor) {
  return (nomes[grupo] && nomes[grupo][valor]) || valor;
}

function mostrarFicha(z, painel) {
  const url = new URL(location.href);
  if (z) url.searchParams.set('zona', z.id); else url.searchParams.delete('zona');
  history.replaceState(null, '', url);
  document.body.classList.toggle('zona-aberta', !!z);
  painel.mostrar(z);
}

// ------------------------------------------------------------ filtros

function montarFiltros(zonas, dados, mapa) {
  const { nomes, faccoes, textosZonas, encantamento } = dados;
  const profissoes = textosZonas.ideal.recursos;
  const unicos = (lista) => [...new Set(lista.filter((v) => v != null))];
  const tiersRecurso = unicos(zonas.flatMap((z) => Object.values(z.recursos || {}).flat())).sort((a, b) => a - b);
  // recursos que contam para o filtro: as profissões escolhidas, ou todos se nenhuma
  const recursosAlvo = (z, esc) => Object.keys(z.recursos || {}).filter((r) => !esc.recurso.size || esc.recurso.has(r));
  const grupos = [
    { chave: 'recurso', titulo: 'Profissão (coleta)', opcoes: Object.keys(nomes.recursos),
      nome: (v) => `${(profissoes[v] || [v])[0]} · ${rotulo('recursos', nomes, v)}`,
      teste: (z, sel) => [...sel].some((r) => z.recursos && z.recursos[r]) },
    { chave: 'tierRecurso', titulo: 'Tier do recurso', opcoes: tiersRecurso, nome: (v) => `T${v}`,
      teste: (z, sel, esc) => recursosAlvo(z, esc).some((r) => z.recursos[r].some((t) => sel.has(t))) },
    { chave: 'cat', titulo: 'Tipo de zona', opcoes: ['azul', 'amarela', 'vermelha', 'preta', 'cidade'],
      nome: (v) => rotulo('categorias', nomes, v), valor: (z) => z.cat },
    { chave: 'tier', titulo: 'Tier da zona', opcoes: unicos(zonas.filter((z) => z.cat !== 'cidade').map((z) => z.tier)).sort((a, b) => a - b),
      nome: (v) => `T${v}`, valor: (z) => z.tier },
    { chave: 'bioma', titulo: 'Bioma', opcoes: unicos(zonas.map((z) => z.bioma)),
      nome: (v) => rotulo('biomas', nomes, v), valor: (z) => z.bioma },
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
      return g.teste ? g.teste(z, sel, escolhidos) : sel.has(g.valor(z));
    });
  }

  function aplicar() {
    const visiveis = mapa.filtrar(passa);
    const ativos = Object.values(escolhidos).reduce((n, s) => n + s.size, 0);
    $('#total-visiveis').textContent = `${visiveis} de ${zonas.length} zonas`;
    const contador = $('#contador-filtros');
    contador.hidden = !ativos;
    contador.textContent = ativos;
    melhores();
  }

  // "Onde coletar": com uma profissão escolhida, lista as zonas que passam no filtro, da melhor para a pior.
  // Regra (sem IA): maior tier do recurso na zona; empate -> maior chance de vir encantado nesse tier;
  // depois, a zona mais segura.
  const PERIGO = { cidade: 0, azul: 1, amarela: 2, vermelha: 3, preta: 4 };
  function chanceEncantado(z, tier) {
    const tab = encantamento[z.encantamento];
    const v = tab && (tab[String(tier)] || tab.demais);
    return tier >= 4 && v ? Math.round((100 - v[0]) * 10) / 10 : 0;
  }
  function melhores() {
    const caixa = $('#melhores');
    const sel = escolhidos.recurso;
    if (!sel.size) { caixa.hidden = true; return; }
    const tiersSel = escolhidos.tierRecurso;
    const linhas = [];
    for (const z of zonas) {
      if (!passa(z)) continue;
      for (const r of recursosAlvo(z, escolhidos)) {
        const tiers = z.recursos[r].filter((t) => !tiersSel.size || tiersSel.has(t));
        if (!tiers.length) continue;
        const tier = Math.max(...tiers);
        linhas.push({ z, r, tier, enc: chanceEncantado(z, tier) });
      }
    }
    linhas.sort((a, b) => b.tier - a.tier || b.enc - a.enc || PERIGO[a.z.cat] - PERIGO[b.z.cat] || a.z.nome.localeCompare(b.z.nome));
    const nomesProf = [...sel].map((r) => (profissoes[r] || [r])[0].toLowerCase());
    $('#melhores-titulo').textContent = `Onde coletar: ${nomesProf.join(', ')}`;
    $('#melhores-regra').textContent = linhas.length
      ? 'Do maior tier para o menor; no empate, mais chance de recurso encantado e depois a zona mais segura.'
      : 'Nenhuma zona com esse recurso nos filtros escolhidos.';
    const itens = linhas.slice(0, 12).map(({ z, r, tier, enc }) => {
      const li = criar('li');
      const b = criar('button', 'albion-melhor');
      b.type = 'button';
      const info = [`${rotulo('recursos', nomes, r)} até T${tier}`];
      if (enc) info.push(`${String(enc).replace('.', ',')}% encantado`);
      info.push(rotulo('categorias', nomes, z.cat));
      b.append(criar('span', `albion-ponto cat-${z.cat}`), criar('strong', null, z.nome), criar('small', null, info.join(' · ')));
      b.addEventListener('click', () => {
        if (MOBILE.matches) document.querySelector('[data-fechar="filtros"]')?.click();
        mapa.selecionar(z.id);
        mapa.focar(z.id);
      });
      li.append(b);
      return li;
    });
    if (linhas.length > 12) itens.push(criar('li', 'albion-suave', `…e mais ${linhas.length - 12} no mapa.`));
    $('#melhores-lista').replaceChildren(...itens);
    caixa.hidden = false;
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
