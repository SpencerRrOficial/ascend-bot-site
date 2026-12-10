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
