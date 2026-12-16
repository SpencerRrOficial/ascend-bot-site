// Site do Asky: números ao vivo, foto do Asky, links do bot e novidades (vindos do próprio bot).
"use strict";

// Idioma da página (pt, en ou es) e os textos que o JavaScript escreve na tela.
const LINGUA_SITE = ((document.documentElement.lang || "pt").slice(0, 2).toLowerCase());
const TEXTOS_SITE = {
  pt: { local: "pt-BR", mil: " mil", nenhuma: "Nenhuma novidade ainda.",
        erro: "Não foi possível carregar as novidades agora. Tente de novo em instantes.",
        ligar: "Ligar a música de fundo", desligar: "Desligar a música de fundo",
        esperando: "A música volta quando você clicar na página", volume: "Volume da música de fundo",
        anonimo: "Anônimo", novo: "novo no Discord", ano: "1 ano de Discord", anos: "{n} anos de Discord",
        mes: "1 mês de Discord", meses: "{n} meses de Discord", menos: "Mostrar menos", mais: "Ver o top 100" },
  en: { local: "en-US", mil: "k", nenhuma: "No updates yet.",
        erro: "Couldn't load the updates right now. Please try again in a moment.",
        ligar: "Turn on background music", desligar: "Turn off background music",
        esperando: "The music comes back when you click on the page", volume: "Background music volume",
        anonimo: "Anonymous", novo: "new on Discord", ano: "1 year on Discord", anos: "{n} years on Discord",
        mes: "1 month on Discord", meses: "{n} months on Discord", menos: "Show less", mais: "See the top 100" },
  es: { local: "es-ES", mil: " mil", nenhuma: "Todavía no hay novedades.",
        erro: "No se pudieron cargar las novedades ahora. Inténtalo de nuevo en unos instantes.",
        ligar: "Activar la música de fondo", desligar: "Desactivar la música de fondo",
        esperando: "La música vuelve cuando hagas clic en la página", volume: "Volumen de la música de fondo",
        anonimo: "Anónimo", novo: "nuevo en Discord", ano: "1 año en Discord", anos: "{n} años en Discord",
        mes: "1 mes en Discord", meses: "{n} meses en Discord", menos: "Mostrar menos", mais: "Ver el top 100" },
};
const TX = TEXTOS_SITE[LINGUA_SITE] || TEXTOS_SITE.pt;

(function () {
  const BOT = "https://painel.askybotoficial.com.br";

  // idioma: o site lembra a escolha feita no botão 🌐 e abre direto nela na próxima visita
  const CHAVE_IDIOMA = "asky_idioma";
  document.querySelectorAll("[data-idioma]").forEach((a) => {
    a.addEventListener("click", () => { try { localStorage.setItem(CHAVE_IDIOMA, a.dataset.idioma); } catch (e) { /* ok */ } });
  });
  let preferido = null;
  try { preferido = localStorage.getItem(CHAVE_IDIOMA); } catch (e) { /* sem memória */ }
  let vemDoSite = false;
  try { vemDoSite = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) { /* ok */ }
  if (preferido && preferido !== LINGUA_SITE && !vemDoSite) {
    const destino = document.querySelector('[data-idioma="' + preferido + '"]');
    if (destino) { location.replace(destino.getAttribute("href") + location.hash); return; }
  }
  // fecha o menu de idiomas ao clicar fora dele
  const menuIdioma = document.querySelector("details.idioma");
  if (menuIdioma) {
    document.addEventListener("click", (ev) => { if (!menuIdioma.contains(ev.target)) menuIdioma.removeAttribute("open"); });
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") menuIdioma.removeAttribute("open"); });
  }

  // menu do celular
  const cab = document.querySelector(".cabecalho");
  const botaoMenu = document.querySelector(".abrir-menu");
  if (cab && botaoMenu) {
    botaoMenu.addEventListener("click", () => {
      const aberto = cab.classList.toggle("aberto");
      botaoMenu.setAttribute("aria-expanded", aberto ? "true" : "false");
    });
  }

  // links que dependem do bot (funcionam mesmo antes do bot responder)
  document.querySelectorAll("[data-adicionar]").forEach((a) => (a.href = BOT + "/api/adicionar"));
  document.querySelectorAll("[data-oficial]").forEach((a) => (a.href = BOT + "/api/servidor-oficial"));
  document.querySelectorAll("[data-painel]").forEach((a) => (a.href = BOT + "/painel"));
  document.querySelectorAll("[data-contato]").forEach((a) => (a.href = BOT + "/painel#/contato"));

  // visitas: só na página inicial, uma vez por dia neste navegador (o bot guarda só o total)
  const inicio = document.querySelector("[data-visitas]");
  let hoje = "";
  try { hoje = new Date().toISOString().slice(0, 10); } catch (e) { /* sem data */ }
  let contar = false;
  try { contar = !!inicio && localStorage.getItem("asky_visita") !== hoje; } catch (e) { contar = !!inicio; }
  const visita = contar
    ? fetch(BOT + "/api/visita", { method: "POST" }).then(() => { try { localStorage.setItem("asky_visita", hoje); } catch (e) { /* ok */ } }).catch(() => {})
    : Promise.resolve();

  function formatar(n) {
    if (typeof n !== "number") return "—";
    return n >= 1000 ? (n / 1000).toLocaleString(TX.local, { maximumFractionDigits: 1 }) + TX.mil : n.toLocaleString(TX.local);
  }
  function definir(chave, valor) {
    document.querySelectorAll("[data-" + chave + "]").forEach((e) => (e.textContent = valor));
  }

  const cdn = (u) => typeof u === "string" && u.startsWith("https://cdn.discordapp.com/");
  visita.then(() => fetch(BOT + "/api/status")).then((r) => r.json()).then((s) => {
    definir("servidores", formatar(s.servidores));
    definir("membros", formatar(s.membros));
    if (s.versao) definir("versao", "v" + s.versao);
    if (typeof s.avatar === "string" && s.avatar.startsWith("https://cdn.discordapp.com/")) {
      document.querySelectorAll("img[data-asky]").forEach((img) => (img.src = s.avatar));
    }
    if (s.preco_pro) definir("preco", s.preco_pro);
    if (s.visitas) definir("visitas", formatar(s.visitas.total));
    if (s.criador) {
      definir("criador-nome", s.criador.nome);
      definir("criador-usuario", "· @" + s.criador.usuario);
      if (cdn(s.criador.avatar)) document.querySelectorAll("img[data-criador-avatar]").forEach((img) => (img.src = s.criador.avatar));
    }
  }).catch(() => { /* o site continua funcionando sem os números */ });

  // página de novidades
  const lista = document.getElementById("novidades");
  if (lista) {
    fetch(BOT + "/api/novidades").then((r) => r.json()).then((itens) => {
      lista.replaceChildren();
      for (const n of itens) {
        const caixa = document.createElement("article");
        caixa.className = "versao";
        const topo = document.createElement("div");
        topo.className = "topo-versao";
        const numero = document.createElement("span");
        numero.className = "numero-versao";
        numero.textContent = "v" + n.versao;
        const quando = document.createElement("span");
        quando.className = "quando";
        const data = new Date(n.data + "T12:00:00");
        quando.textContent = isNaN(data) ? n.data : data.toLocaleDateString(TX.local, { day: "2-digit", month: "long", year: "numeric" });
        topo.append(numero, quando);
        const titulo = document.createElement("h2");
        titulo.textContent = n.titulo;
        const ul = document.createElement("ul");
        for (const m of n.mudancas) {
          const li = document.createElement("li");
          li.textContent = m;
          ul.append(li);
        }
        caixa.append(topo, titulo, ul);
        lista.append(caixa);
      }
      if (!itens.length) lista.textContent = TX.nenhuma;
    }).catch(() => {
      lista.textContent = TX.erro;
    });
  }
})();

// Vitrine da página inicial: exemplos de mensagens de todos os sistemas do Asky.
// - Balões do topo: cada lado troca de exemplo sozinho (um lado de cada vez).
// - "O Asky em ação": lista de sistemas + janela parecida com o Discord; passa sozinha até a pessoa
//   clicar em um sistema. Quem prefere menos movimento no sistema não vê nada trocando sozinho.
(function () {
  const calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const baloes = Array.from(document.querySelectorAll("[data-balao]"));
  if (baloes.length && !calmo) {
    let vez = 0;
    setInterval(() => {
      if (document.hidden) return;
      const balao = baloes[vez % baloes.length];
      vez += 1;
      const cartoes = Array.from(balao.children);
      if (cartoes.length < 2) return;
      const atual = cartoes.findIndex((c) => c.classList.contains("ativo"));
      cartoes[atual < 0 ? 0 : atual].classList.remove("ativo");
      cartoes[(atual + 1) % cartoes.length].classList.add("ativo");
    }, 2600);
  }

  const vitrine = document.querySelector("[data-vitrine]");
  if (!vitrine) return;
  const abas = Array.from(vitrine.querySelectorAll("[data-exemplo]"));
  const lista = vitrine.querySelector(".vitrine-abas");
  let indice = 0;
  let parado = calmo;
  let visivel = false;

  function mostrar(i, foco) {
    indice = (i + abas.length) % abas.length;
    abas.forEach((aba, n) => {
      const ativa = n === indice;
      aba.setAttribute("aria-selected", ativa ? "true" : "false");
      aba.tabIndex = ativa ? 0 : -1;
      const painel = document.getElementById(aba.getAttribute("aria-controls"));
      if (painel) painel.hidden = !ativa;
    });
    const aba = abas[indice];
    if (foco) aba.focus();
    // no celular a lista é uma fileira com rolagem: deixa a aba escolhida à vista (sem rolar a página)
    if (lista && lista.scrollWidth > lista.clientWidth) {
      lista.scrollTo({ left: aba.offsetLeft - (lista.clientWidth - aba.offsetWidth) / 2, behavior: calmo ? "auto" : "smooth" });
    }
  }

  abas.forEach((aba, n) => {
    aba.tabIndex = n === 0 ? 0 : -1;
    aba.addEventListener("click", () => { parado = true; mostrar(n); });
    aba.addEventListener("keydown", (ev) => {
      const passo = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
      if (passo) { ev.preventDefault(); parado = true; mostrar(indice + passo, true); }
      else if (ev.key === "Home") { ev.preventDefault(); parado = true; mostrar(0, true); }
      else if (ev.key === "End") { ev.preventDefault(); parado = true; mostrar(abas.length - 1, true); }
    });
  });

  let emCima = false;
  vitrine.addEventListener("mouseenter", () => { emCima = true; });
  vitrine.addEventListener("mouseleave", () => { emCima = false; });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((itens) => { visivel = itens.some((i) => i.isIntersecting); }, { threshold: 0.35 })
      .observe(vitrine);
  } else {
    visivel = true;
  }
  setInterval(() => {
    if (!parado && visivel && !emCima && !document.hidden) mostrar(indice + 1);
  }, 4500);
})();

// Música de fundo: trilha ambiente criada aqui mesmo pelo navegador (sem arquivo de áudio).
// Começa desligada; só toca depois que a pessoa liga no botão, e o site lembra a escolha.
(function () {
  const Contexto = window.AudioContext || window.webkitAudioContext;
  if (!Contexto) return;

  const CHAVE = "asky_musica";
  const CHAVE_VOLUME = "asky_musica_volume";
  const VOLUME_PADRAO = 60; // de 0 a 100
  const DURACAO = 8; // segundos por acorde
  // acordes (notas MIDI) e o baixo de cada um: Fmaj7, Em7, Dm9, Am7
  const ACORDES = [
    { notas: [53, 57, 60, 64], baixo: 41 },
    { notas: [52, 55, 59, 62], baixo: 40 },
    { notas: [50, 53, 57, 60, 64], baixo: 38 },
    { notas: [55, 57, 60, 64], baixo: 45 },
  ];
  const MELODIA = [69, 72, 74, 76, 79, 81, 84]; // pentatônica, para os "brilhos"

  let ctx = null, mestre = null, entradaPad = null, entradaBrilho = null;
  let proximo = 0, indice = 0;
  let ligada = false;
  let nivel = VOLUME_PADRAO;
  try {
    ligada = localStorage.getItem(CHAVE) === "1";
    const v = parseInt(localStorage.getItem(CHAVE_VOLUME), 10);
    if (v >= 0 && v <= 100) nivel = v;
  } catch (e) { /* sem memória */ }

  // volume da barrinha (0 a 100) para o volume do som; a curva deixa o ajuste mais natural ao ouvido
  const ganho = () => 0.8 * Math.pow(nivel / 100, 1.5);

  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function lado(destino, valor) {
    if (!ctx.createStereoPanner) return destino;
    const p = ctx.createStereoPanner();
    p.pan.value = valor;
    p.connect(destino);
    return p;
  }

  function reverberacao() {
    // ruído que vai sumindo, criado na hora
    const tam = Math.floor(ctx.sampleRate * 3.5);
    const buf = ctx.createBuffer(2, tam, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < tam; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / tam, 3);
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
  }

  function montar() {
    ctx = new Contexto();
    mestre = ctx.createGain();
    mestre.gain.value = 0;
    const suave = ctx.createBiquadFilter();
    suave.type = "lowpass";
    suave.frequency.value = 5000;
    suave.Q.value = 0.5;
    mestre.connect(suave).connect(ctx.destination);

    // filtro geral que "respira" devagar
    const filtro = ctx.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.frequency.value = 1400;
    filtro.Q.value = 0.6;
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 0.05;
    lfoG.gain.value = 500;
    lfo.connect(lfoG).connect(filtro.frequency);
    lfo.start();
    filtro.connect(mestre);

    const rev = reverberacao();
    const revFiltro = ctx.createBiquadFilter(); // eco sem "ar" de ruído
    revFiltro.type = "lowpass";
    revFiltro.frequency.value = 2500;
    const revG = ctx.createGain();
    revG.gain.value = 0.5;
    rev.connect(revFiltro).connect(revG).connect(mestre);

    entradaPad = ctx.createGain();
    entradaPad.connect(filtro);
    entradaPad.connect(rev);

    // brilhos com eco repetido
    entradaBrilho = ctx.createGain();
    const atraso = ctx.createDelay(2);
    atraso.delayTime.value = 0.45;
    const volta = ctx.createGain();
    volta.gain.value = 0.35;
    entradaBrilho.connect(mestre);
    entradaBrilho.connect(rev);
    entradaBrilho.connect(atraso);
    atraso.connect(volta).connect(atraso);
    atraso.connect(rev);
    atraso.connect(mestre);

    proximo = ctx.currentTime + 0.2;
    setInterval(agendar, 250);
  }

  function pad(nota, t, fim, pan) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.06, t + 2.5);
    g.gain.setValueAtTime(0.06, fim);
    g.gain.linearRampToValueAtTime(0, fim + 3);
    g.connect(lado(entradaPad, pan));
    for (const desvio of [-4, 4]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = freq(nota);
      o.detune.value = desvio;
      o.connect(g);
      o.start(t);
      o.stop(fim + 3.1);
    }
  }

  function baixo(nota, t, fim) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 1);
    g.gain.setValueAtTime(0.16, fim - 0.5);
    g.gain.linearRampToValueAtTime(0, fim + 1);
    g.connect(mestre);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq(nota);
    o.connect(g);
    o.start(t);
    o.stop(fim + 1.1);
  }

  function brilho(nota, t) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    g.connect(lado(entradaBrilho, Math.random() * 1.2 - 0.6));
    [[1, 1], [2, 0.25]].forEach(([mult, vol]) => {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq(nota) * mult;
      og.gain.value = vol;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + 3);
    });
  }

  function agendar() {
    // com a música pausada o relógio do áudio para, então nada novo é agendado
    while (proximo < ctx.currentTime + 1.5) {
      const a = ACORDES[indice % ACORDES.length];
      const t = proximo, fim = t + DURACAO;
      a.notas.forEach((n, i) => pad(n, t, fim, (i / (a.notas.length - 1)) * 1.2 - 0.6));
      baixo(a.baixo, t, fim);
      const quantos = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < quantos; i++) {
        brilho(MELODIA[Math.floor(Math.random() * MELODIA.length)], t + 0.8 + Math.random() * (DURACAO - 1.5));
      }
      proximo += DURACAO;
      indice++;
    }
  }

  function volume(alvo, segundos) {
    const agora = ctx.currentTime;
    mestre.gain.cancelScheduledValues(agora);
    mestre.gain.setValueAtTime(mestre.gain.value, agora);
    mestre.gain.linearRampToValueAtTime(alvo, agora + segundos);
  }

  // botão discreto no canto da tela
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = "botao-musica";
  const nota = document.createElement("span");
  nota.className = "icone-nota";
  nota.textContent = "♪";
  nota.setAttribute("aria-hidden", "true");
  const barras = document.createElement("span");
  barras.className = "barras";
  barras.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i++) barras.append(document.createElement("i"));
  botao.append(nota, barras);
  const faixa = document.createElement("span");
  faixa.className = "faixa-volume";
  const regua = document.createElement("input");
  regua.type = "range";
  regua.min = "0";
  regua.max = "100";
  regua.step = "1";
  regua.value = String(nivel);
  regua.className = "volume-musica";
  regua.setAttribute("aria-label", TX.volume);
  regua.title = "Volume";
  faixa.append(regua);
  const caixa = document.createElement("div");
  caixa.className = "musica";
  caixa.append(faixa, botao);
  document.body.append(caixa);

  regua.addEventListener("input", () => {
    nivel = parseInt(regua.value, 10) || 0;
    try { localStorage.setItem(CHAVE_VOLUME, String(nivel)); } catch (e) { /* ok */ }
    if (ctx && ligada) volume(ganho(), 0.15);
  });

  const tocando = () => !!ctx && ctx.state === "running";

  function mostrar() {
    const agora = ligada && tocando();
    caixa.classList.toggle("ligada", ligada);
    botao.classList.toggle("tocando", agora);
    botao.classList.toggle("esperando", ligada && !agora);
    botao.setAttribute("aria-pressed", ligada ? "true" : "false");
    botao.setAttribute("aria-label", ligada ? TX.desligar : TX.ligar);
    botao.title = !ligada ? TX.ligar : agora ? TX.desligar : TX.esperando;
  }

  function tocar() {
    if (!ctx) montar();
    volume(ganho(), 3);
    Promise.resolve(ctx.resume()).then(mostrar, mostrar);
  }

  function parar() {
    if (!ctx) return mostrar();
    volume(0, 0.6);
    setTimeout(() => { if (!ligada) Promise.resolve(ctx.suspend()).then(mostrar, mostrar); }, 700);
    mostrar();
  }

  botao.addEventListener("click", () => {
    // esperando o navegador liberar: o clique no botão já libera e começa a tocar
    ligada = !(ligada && tocando());
    try { localStorage.setItem(CHAVE, ligada ? "1" : "0"); } catch (e) { /* ok */ }
    ligada ? tocar() : parar();
  });

  // quem deixou ligada: o navegador só deixa tocar depois do primeiro clique ou tecla na página
  if (ligada) {
    tocar();
    const continuar = (ev) => {
      if (caixa.contains(ev.target)) return; // o próprio botão cuida disso
      ["pointerdown", "keydown"].forEach((e) => document.removeEventListener(e, continuar, true));
      if (ligada && !tocando()) tocar();
    };
    ["pointerdown", "keydown"].forEach((e) => document.addEventListener(e, continuar, true));
  }
  mostrar();
})();

// Ranking global da economia (página inicial): pódio dos 3 primeiros e a lista até o 100º.
(function () {
  const caixa = document.querySelector("[data-ranking]");
  if (!caixa) return;
  const BOT = "https://painel.askybotoficial.com.br";
  const podio = caixa.querySelector("[data-podio]");
  const lista = caixa.querySelector("[data-lista-ranking]");
  const vazio = caixa.querySelector("[data-ranking-vazio]");
  const botao = caixa.querySelector("[data-ranking-mais]");
  const calmo = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const INICIAL = 10;
  const MEDALHAS = { 1: "🥇", 2: "🥈", 3: "🥉" };

  function idade(criado) {
    if (!criado) return "";
    const dias = (Date.now() / 1000 - criado) / 86400;
    if (dias < 30) return TX.novo;
    const anos = Math.floor(dias / 365.25);
    if (anos >= 1) return anos === 1 ? TX.ano : TX.anos.replace("{n}", anos);
    const meses = Math.floor(dias / 30.44);
    return meses <= 1 ? TX.mes : TX.meses.replace("{n}", meses);
  }
  function foto(j, classe) {
    const cdn = typeof j.avatar === "string" && j.avatar.startsWith("https://cdn.discordapp.com/");
    if (cdn && !j.anonimo) {
      const img = document.createElement("img");
      img.className = classe; img.src = j.avatar; img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => img.replaceWith(letra(j, classe)), { once: true });
      return img;
    }
    return letra(j, classe);
  }
  function letra(j, classe) {
    const d = document.createElement("div");
    d.className = classe + " sem-foto";
    d.textContent = j.anonimo ? "🕶️" : (String(j.nome || "?").trim()[0] || "?").toUpperCase();
    return d;
  }
  function nome(j) { return j.anonimo ? TX.anonimo : String(j.nome || "?"); }
  function valorCompleto(j) {
    const n = Number(j.valor);
    return isFinite(n) && n < 1e15 ? n.toLocaleString(TX.local) : String(j.valor);
  }
  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  function cartaoPodio(j) {
    const c = el("div", "degrau degrau-" + j.posicao);
    if (j.posicao === 1) c.append(el("span", "coroa", "👑"));
    const moldura = el("div", "moldura");
    moldura.append(foto(j, "avatar-podio"));
    c.append(moldura, el("span", "medalha", MEDALHAS[j.posicao]), el("strong", "nome-podio", nome(j)));
    const i = idade(j.criado);
    if (i) c.append(el("span", "idade", i));
    const v = el("span", "valor-podio moeda", j.compacto);
    v.title = valorCompleto(j);
    c.append(v, el("div", "base", "#" + j.posicao));
    return c;
  }
  function linha(j, i) {
    const li = el("li", "linha-ranking");
    li.append(el("span", "pos", "#" + j.posicao), foto(j, "avatar-linha"));
    const info = el("div", "info");
    info.append(el("strong", "", nome(j)));
    const id = idade(j.criado);
    if (id) info.append(el("span", "idade", id));
    const v = el("span", "valor moeda", j.compacto);
    v.title = valorCompleto(j);
    li.append(info, v);
    if (!calmo) li.style.transitionDelay = Math.min(i, 12) * 45 + "ms";
    return li;
  }

  function mostrar(jogadores) {
    podio.replaceChildren();
    lista.replaceChildren();
    if (!jogadores.length) { vazio.hidden = false; return; }
    vazio.hidden = true;
    const topo = jogadores.slice(0, 3);
    // ordem visual: 2º, 1º, 3º
    for (const p of [2, 1, 3]) {
      const j = topo.find((x) => x.posicao === p);
      if (j) podio.append(cartaoPodio(j));
    }
    const resto = jogadores.slice(3);
    resto.forEach((j, i) => {
      const li = linha(j, i);
      if (i >= INICIAL) li.classList.add("escondida");
      lista.append(li);
    });
    if (resto.length > INICIAL) {
      botao.hidden = false;
      botao.textContent = TX.mais;
      botao.onclick = () => {
        const abrir = botao.dataset.aberto !== "1";
        botao.dataset.aberto = abrir ? "1" : "";
        lista.querySelectorAll(".linha-ranking").forEach((li, i) => {
          if (i >= INICIAL) li.classList.toggle("escondida", !abrir);
        });
        botao.textContent = abrir ? TX.menos : TX.mais;
        observar();
      };
    }
    observar();
  }

  let olho = null;
  function observar() {
    const alvos = caixa.querySelectorAll(".degrau:not(.visivel), .linha-ranking:not(.visivel):not(.escondida)");
    if (calmo || !("IntersectionObserver" in window)) { alvos.forEach((a) => a.classList.add("visivel")); return; }
    if (!olho) {
      olho = new IntersectionObserver((entradas) => {
        for (const e of entradas) {
          if (e.isIntersecting) { e.target.classList.add("visivel"); olho.unobserve(e.target); }
        }
      }, { threshold: 0.15 });
    }
    alvos.forEach((a) => olho.observe(a));
  }

  fetch(BOT + "/api/economia/ranking").then((r) => r.json()).then((d) => {
    mostrar(Array.isArray(d.jogadores) ? d.jogadores.slice(0, 100) : []);
  }).catch(() => { vazio.hidden = false; });
})();

// Cursor do Asky: rastro cósmico (cauda de cometa + poeira de estrelas) e explosão de estrelas no clique.
// Leve: os brilhos são desenhados uma vez só (carimbos) e só copiados a cada quadro; nada roda com o mouse parado.
// Só em computador (mouse) e só se a pessoa não pediu menos movimento no sistema.
(() => {
  if (!window.matchMedia || !matchMedia("(pointer: fine)").matches) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const tela = document.createElement("canvas");
  tela.className = "rastro-cosmico";
  tela.setAttribute("aria-hidden", "true");
  document.body.appendChild(tela);
  const ctx = tela.getContext("2d");
  if (!ctx) return;
  const CORES = [[247, 218, 130], [232, 190, 74], [255, 255, 255], [161, 123, 255], [47, 200, 232], [255, 110, 176]];
  const CAUDA_MS = 380, MAX_POEIRA = 110, TAM = 32;

  // carimbos: um brilho redondo e uma estrela de quatro pontas para cada cor
  function carimbo(cor, estrela) {
    const c = document.createElement("canvas");
    c.width = c.height = TAM;
    const g = c.getContext("2d");
    const [r, gr, b] = cor;
    const luz = g.createRadialGradient(TAM / 2, TAM / 2, 0, TAM / 2, TAM / 2, TAM / 2);
    luz.addColorStop(0, `rgba(255,255,255,1)`);
    luz.addColorStop(0.18, `rgba(${r},${gr},${b},0.95)`);
    luz.addColorStop(0.45, `rgba(${r},${gr},${b},0.25)`);
    luz.addColorStop(1, `rgba(${r},${gr},${b},0)`);
    g.fillStyle = luz;
    if (estrela) {
      const m = TAM / 2, q = TAM * 0.06;
      g.beginPath();
      g.moveTo(m, 0); g.quadraticCurveTo(m + q, m - q, TAM, m); g.quadraticCurveTo(m + q, m + q, m, TAM);
      g.quadraticCurveTo(m - q, m + q, 0, m); g.quadraticCurveTo(m - q, m - q, m, 0);
      g.fill();
      g.globalAlpha = 0.6;
      g.beginPath(); g.arc(m, m, TAM * 0.22, 0, Math.PI * 2); g.fill();
    } else {
      g.fillRect(0, 0, TAM, TAM);
    }
    return c;
  }
  const BRILHOS = CORES.map((c) => carimbo(c, false));
  const ESTRELAS = CORES.map((c) => carimbo(c, true));

  const pontos = [], poeira = [];
  let W = 0, H = 0, rodando = false;
  function medir() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr);
    tela.style.width = W + "px"; tela.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  medir();
  addEventListener("resize", medir, { passive: true });

  function grao(x, y, vx, vy, tam, vida, estrela) {
    if (poeira.length >= MAX_POEIRA) poeira.shift();
    const n = (Math.random() * CORES.length) | 0;
    poeira.push({ x, y, vx, vy, tam, vida: 0, max: vida, img: estrela ? ESTRELAS[n] : BRILHOS[n], fase: Math.random() * 6 });
  }
  function iniciar() { if (!rodando) { rodando = true; antes = performance.now(); requestAnimationFrame(quadro); } }

  let ultimoGrao = 0;
  document.addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "mouse") return;
    const agora = performance.now();
    pontos.push({ x: ev.clientX, y: ev.clientY, t: agora });
    if (pontos.length > 40) pontos.shift();
    if (agora - ultimoGrao > 30) {
      ultimoGrao = agora;
      grao(ev.clientX + (Math.random() - 0.5) * 8, ev.clientY + (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 0.5, 0.15 + Math.random() * 0.35, 5 + Math.random() * 9,
        650 + Math.random() * 750, Math.random() < 0.35);
    }
    iniciar();
  }, { passive: true });

  document.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "mouse") return;
    for (let i = 0; i < 22; i++) {
      const ang = (Math.PI * 2 * i) / 22 + Math.random() * 0.25;
      const vel = 1.6 + Math.random() * 3.2;
      grao(ev.clientX, ev.clientY, Math.cos(ang) * vel, Math.sin(ang) * vel, 9 + Math.random() * 12,
        600 + Math.random() * 450, i % 3 === 0);
    }
    const onda = document.createElement("span");
    onda.className = "onda-clique";
    onda.setAttribute("aria-hidden", "true");
    onda.style.left = ev.clientX + "px";
    onda.style.top = ev.clientY + "px";
    onda.addEventListener("animationend", () => onda.remove(), { once: true });
    document.body.appendChild(onda);
    iniciar();
  }, { passive: true });

  let antes = 0;
  function quadro(agora) {
    const passo = Math.min(3, (agora - antes) / 16.7);
    antes = agora;
    ctx.clearRect(0, 0, W, H);
    while (pontos.length && agora - pontos[0].t > CAUDA_MS) pontos.shift();
    ctx.globalCompositeOperation = "lighter";

    // cauda de cometa: grossa e dourada na ponta, fina e roxa no fim (duas passadas: brilho largo e núcleo claro)
    if (pontos.length > 1) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const total = pontos.length - 1;
      for (let i = 1; i <= total; i++) {
        const a = pontos[i - 1], b = pontos[i];
        const k = i / total;
        const forca = k * Math.max(0, 1 - (agora - b.t) / CAUDA_MS);
        if (forca < 0.02) continue;
        const r = (161 + 86 * k) | 0, g = (123 + 95 * k) | 0, bl = (255 - 125 * k) | 0;
        ctx.strokeStyle = `rgba(${r},${g},${bl},${0.34 * forca})`;
        ctx.lineWidth = 6 + 16 * forca;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = `rgba(255,246,220,${0.75 * forca})`;
        ctx.lineWidth = 1 + 3 * forca;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }

    // poeira de estrelas (só copia os carimbos)
    for (let i = poeira.length - 1; i >= 0; i--) {
      const p = poeira[i];
      p.vida += 16.7 * passo;
      if (p.vida >= p.max) { poeira.splice(i, 1); continue; }
      p.x += p.vx * passo; p.y += p.vy * passo;
      p.vx *= 0.95; p.vy = p.vy * 0.95 + 0.012 * passo;
      const resto = 1 - p.vida / p.max;
      ctx.globalAlpha = resto * (0.55 + 0.45 * Math.sin(p.fase + p.vida / 70));
      const t = p.tam * (0.55 + 0.45 * resto);
      ctx.drawImage(p.img, p.x - t / 2, p.y - t / 2, t, t);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    if (pontos.length || poeira.length) requestAnimationFrame(quadro);
    else { rodando = false; ctx.clearRect(0, 0, W, H); }
  }
})();
