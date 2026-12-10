// Site do Asky: números ao vivo, foto do Asky, links do bot e novidades (vindos do próprio bot).
"use strict";
(function () {
  const BOT = "https://worker-production-eaa278dc.up.railway.app";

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
    return n >= 1000 ? (n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : n.toLocaleString("pt-BR");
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
        quando.textContent = isNaN(data) ? n.data : data.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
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
      if (!itens.length) lista.textContent = "Nenhuma novidade ainda.";
    }).catch(() => {
      lista.textContent = "Não foi possível carregar as novidades agora. Tente de novo em instantes.";
    });
  }
})();

// Música de fundo: trilha ambiente criada aqui mesmo pelo navegador (sem arquivo de áudio).
// Começa desligada; só toca depois que a pessoa liga no botão, e o site lembra a escolha.
(function () {
  const Contexto = window.AudioContext || window.webkitAudioContext;
  if (!Contexto) return;

  const CHAVE = "asky_musica";
  const VOLUME = 0.35;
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
  try { ligada = localStorage.getItem(CHAVE) === "1"; } catch (e) { /* sem memória */ }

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

  function chiado() {
    // leve chiado de vinil, bem baixinho
    const tam = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, tam, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < tam; i++) d[i] = Math.random() < 0.0004 ? (Math.random() * 2 - 1) : (Math.random() * 2 - 1) * 0.02;
    const fonte = ctx.createBufferSource();
    fonte.buffer = buf;
    fonte.loop = true;
    const passa = ctx.createBiquadFilter();
    passa.type = "highpass";
    passa.frequency.value = 1200;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    fonte.connect(passa).connect(g).connect(mestre);
    fonte.start();
  }

  function montar() {
    ctx = new Contexto();
    mestre = ctx.createGain();
    mestre.gain.value = 0;
    mestre.connect(ctx.destination);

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
    const revG = ctx.createGain();
    revG.gain.value = 0.55;
    rev.connect(revG).connect(mestre);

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

    chiado();
    proximo = ctx.currentTime + 0.2;
    setInterval(agendar, 250);
  }

  function pad(nota, t, fim, pan) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035, t + 2.5);
    g.gain.setValueAtTime(0.035, fim);
    g.gain.linearRampToValueAtTime(0, fim + 3);
    g.connect(lado(entradaPad, pan));
    for (const desvio of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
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
  document.body.append(botao);

  const tocando = () => !!ctx && ctx.state === "running";

  function mostrar() {
    const agora = ligada && tocando();
    botao.classList.toggle("tocando", agora);
    botao.classList.toggle("esperando", ligada && !agora);
    botao.setAttribute("aria-pressed", ligada ? "true" : "false");
    botao.setAttribute("aria-label", ligada ? "Desligar a música de fundo" : "Ligar a música de fundo");
    botao.title = !ligada ? "Ligar a música de fundo"
      : agora ? "Desligar a música de fundo"
      : "A música volta quando você clicar na página";
  }

  function tocar() {
    if (!ctx) montar();
    volume(VOLUME, 3);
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
      if (botao.contains(ev.target)) return; // o próprio botão cuida disso
      ["pointerdown", "keydown"].forEach((e) => document.removeEventListener(e, continuar, true));
      if (ligada && !tocando()) tocar();
    };
    ["pointerdown", "keydown"].forEach((e) => document.addEventListener(e, continuar, true));
  }
  mostrar();
})();
