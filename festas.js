// Datas comemorativas do Asky no site e no painel: o mesmo calendário do bot (datas.py).
// Na data, a página ganha o tema (cores e enfeites), uma faixa com a saudação e um selo no topo.
// Leve de propósito: poucos enfeites, animados só com transform/opacity, e nada se mexe para quem pediu menos
// movimento no sistema. Para ver uma data fora de época: ?festa=natal (ou ano_novo, carnaval, pascoa...).
// Arquivo original: ascend-bot/web/festas.js (o gerar_site.py copia para o site).
"use strict";
(() => {
  const L = (document.documentElement.lang || "pt").slice(0, 2).toLowerCase();
  const LINGUA = ["pt", "en", "es"].includes(L) ? L : "pt";

  function pascoa(ano) { // algoritmo de Meeus/Jones/Butcher (igual ao datas.py)
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia);
  }
  const D = (a, m, d) => new Date(a, m - 1, d);
  const mais = (data, n) => new Date(data.getFullYear(), data.getMonth(), data.getDate() + n);

  const DATAS = {
    natal: { periodo: (a) => [D(a, 12, 1), D(a, 12, 26)], emoji: "🎄", particula: "neve",
      textos: { pt: ["Feliz Natal! O Asky deseja boas festas a você e ao seu servidor.", "Especial de Natal"],
                en: ["Merry Christmas! Asky wishes happy holidays to you and your server.", "Christmas edition"],
                es: ["¡Feliz Navidad! Asky te desea felices fiestas a ti y a tu servidor.", "Edición de Navidad"] } },
    ano_novo: { periodo: (a) => [D(a, 12, 27), D(a + 1, 1, 6)], emoji: "🎆", particula: "fogos",
      textos: { pt: ["Feliz Ano Novo! Que o seu servidor tenha um ano incrível com o Asky.", "Especial de Ano Novo"],
                en: ["Happy New Year! May your server have an amazing year with Asky.", "New Year edition"],
                es: ["¡Feliz Año Nuevo! Que tu servidor tenga un año increíble con Asky.", "Edición de Año Nuevo"] } },
    carnaval: { periodo: (a) => [mais(pascoa(a), -50), mais(pascoa(a), -46)], emoji: "🎭", particula: "confete",
      textos: { pt: ["Bom Carnaval! Caia na folia que o Asky cuida do seu servidor.", "Especial de Carnaval"],
                en: ["Happy Carnival! Enjoy the party while Asky looks after your server.", "Carnival edition"],
                es: ["¡Feliz Carnaval! Disfruta la fiesta mientras Asky cuida tu servidor.", "Edición de Carnaval"] } },
    pascoa: { periodo: (a) => [mais(pascoa(a), -3), mais(pascoa(a), 1)], emoji: "🐰", particula: "bolhas",
      textos: { pt: ["Feliz Páscoa! Um abraço doce do Asky para você e o seu servidor.", "Especial de Páscoa"],
                en: ["Happy Easter! A sweet hug from Asky to you and your server.", "Easter edition"],
                es: ["¡Felices Pascuas! Un abrazo dulce de Asky para ti y tu servidor.", "Edición de Pascua"] } },
    criancas: { periodo: (a) => [D(a, 10, 10), D(a, 10, 12)], emoji: "🎈", particula: "confete",
      textos: { pt: ["Feliz Dia das Crianças! Hoje é dia de brincar com /ship, /sorte e /dado.", "Dia das Crianças"],
                en: ["Happy Children's Day! Today is a day to play with Asky's fun commands.", "Children's Day"],
                es: ["¡Feliz Día del Niño! Hoy es día de jugar con los comandos de diversión de Asky.", "Día del Niño"] } },
    halloween: { periodo: (a) => [D(a, 10, 25), D(a, 10, 31)], emoji: "🎃", particula: "morcegos",
      textos: { pt: ["Feliz Halloween! Gostosuras para o seu servidor, travessuras só para os raids.", "Especial de Halloween"],
                en: ["Happy Halloween! Treats for your server, tricks only for the raids.", "Halloween edition"],
                es: ["¡Feliz Halloween! Dulces para tu servidor, trucos solo para los raids.", "Edición de Halloween"] } },
  };

  function dataDe(dia) {
    for (const [chave, d] of Object.entries(DATAS)) {
      for (const ano of [dia.getFullYear() - 1, dia.getFullYear()]) {
        const [ini, fim] = d.periodo(ano);
        if (dia >= ini && dia <= fim) return chave;
      }
    }
    return null;
  }

  let chave = null;
  try {
    const pedida = new URLSearchParams(location.search).get("festa");
    chave = pedida && DATAS[pedida] ? pedida : null;
  } catch (e) { /* sem parâmetro */ }
  const agora = new Date();
  chave = chave || dataDe(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()));
  if (!chave) return;
  const festa = DATAS[chave];
  const [frase, selo] = festa.textos[LINGUA];
  document.documentElement.dataset.festa = chave;

  function montar() {
    // faixa com a saudação (a pessoa pode fechar; o site lembra até a próxima data)
    const lembrar = "asky-festa-fechada";
    const marca = chave + "-" + agora.getFullYear();
    let fechada = false;
    try { fechada = localStorage.getItem(lembrar) === marca; } catch (e) { /* sem armazenamento */ }
    if (!fechada) {
      const faixa = document.createElement("div");
      faixa.className = "faixa-festa";
      faixa.setAttribute("role", "note");
      const texto = document.createElement("span");
      texto.textContent = festa.emoji + " " + frase;
      const fechar = document.createElement("button");
      fechar.type = "button";
      fechar.textContent = "×";
      fechar.setAttribute("aria-label", { pt: "Fechar", en: "Close", es: "Cerrar" }[LINGUA]);
      fechar.addEventListener("click", () => {
        faixa.remove();
        try { localStorage.setItem(lembrar, marca); } catch (e) { /* sem armazenamento */ }
      });
      faixa.append(texto, fechar);
      document.body.prepend(faixa);
    }

    // selo da data ao lado da etiqueta do topo da página inicial
    const etiqueta = document.querySelector(".heroi .etiqueta");
    if (etiqueta) {
      const s = document.createElement("span");
      s.className = "selo-festa";
      s.textContent = festa.emoji + " " + selo;
      etiqueta.after(s);
    }

    // enfeites caindo (ou subindo, ou estourando): poucos e leves
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ceu = document.createElement("div");
    ceu.className = "ceu-festa " + festa.particula;
    ceu.setAttribute("aria-hidden", "true");
    const pequeno = window.innerWidth < 700;
    const qtd = { neve: 34, confete: 22, fogos: 6, bolhas: 14, morcegos: 7 }[festa.particula] || 16;
    const total = pequeno ? Math.ceil(qtd / 2) : qtd;
    for (let i = 0; i < total; i++) {
      const p = document.createElement("i");
      p.style.left = (Math.random() * 100).toFixed(2) + "%";
      if (festa.particula === "fogos") p.style.top = (8 + Math.random() * 55).toFixed(2) + "%";
      if (festa.particula === "morcegos") {
        p.textContent = "🦇";
        p.style.top = (10 + Math.random() * 60).toFixed(2) + "%";
      }
      const tamanho = festa.particula === "neve" ? 4 + Math.random() * 6 : festa.particula === "bolhas" ? 8 + Math.random() * 14 : 6 + Math.random() * 6;
      p.style.setProperty("--t", tamanho.toFixed(1) + "px");
      p.style.setProperty("--cor", "var(--festa-c" + ((i % 4) + 1) + ")");
      p.style.animationDuration = (festa.particula === "fogos" ? 2.6 + Math.random() * 2 : 9 + Math.random() * 10).toFixed(2) + "s";
      p.style.animationDelay = (-Math.random() * 18).toFixed(2) + "s";
      ceu.append(p);
    }
    document.body.append(ceu);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar, { once: true });
  else montar();
})();
