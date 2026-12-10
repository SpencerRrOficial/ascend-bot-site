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

  function formatar(n) {
    if (typeof n !== "number") return "—";
    return n >= 1000 ? (n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : n.toLocaleString("pt-BR");
  }
  function definir(chave, valor) {
    document.querySelectorAll("[data-" + chave + "]").forEach((e) => (e.textContent = valor));
  }

  fetch(BOT + "/api/status").then((r) => r.json()).then((s) => {
    definir("servidores", formatar(s.servidores));
    definir("membros", formatar(s.membros));
    if (s.versao) definir("versao", "v" + s.versao);
    if (typeof s.avatar === "string" && s.avatar.startsWith("https://cdn.discordapp.com/")) {
      document.querySelectorAll("img[data-asky]").forEach((img) => (img.src = s.avatar));
    }
    if (s.preco_pro) definir("preco", s.preco_pro);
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
