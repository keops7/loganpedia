(function () {
  "use strict";

  var state = {
    content: null,
    fraseIndex: 0,
    nivel: "facil",
    letra: null,
    palabraIndex: 0,
    conceptoIndex: 0,
    sonidoCapitulo: 0,
    muted: false,
  };

  try {
    state.muted = localStorage.getItem("loganpedia-muted") === "1";
  } catch (e) {}

  var screens = {};
  document.querySelectorAll(".screen").forEach(function (el) {
    screens[el.id.replace("screen-", "")] = el;
  });

  function goTo(name) {
    Object.keys(screens).forEach(function (k) {
      screens[k].classList.toggle("active", k === name);
    });
    window.speechSynthesis.cancel();
    stopSound();
    var video = document.getElementById("frase-video");
    if (video) video.pause();
    ehParar();
  }

  document.body.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-go]");
    if (!btn) return;
    var target = btn.getAttribute("data-go");
    // goTo primero: corta voz/sonido en curso, y si fuera despues cortaria el
    // sonido que arranca la ronda de ¿Qué suena? nada mas entrar al capitulo.
    goTo(target);
    if (target === "vocab-letras" && btn.dataset.nivel) {
      state.nivel = btn.dataset.nivel;
      buildLetrasGrid();
    }
    if (target === "sonidos" && btn.dataset.capitulo !== undefined) {
      state.sonidoCapitulo = parseInt(btn.dataset.capitulo, 10);
      sonidoAnteriorWord = null;
      nextSonidoRound();
    }
    if (target === "frases" && state.content) {
      renderFrase();
    }
    if (target === "papas") {
      renderPapas();
    }
    if (target === "dobble") {
      startDobble();
    }
    if (target === "comprension") {
      startComprension();
    }
    if (target === "escucha" && btn.dataset.juego) {
      ehStart(btn.dataset.juego);
    }
  });

  // ---------- EDAD (inicio) ----------
  // El inicio se divide en dos grupos: "Desde 2 años" (mirar, escuchar y
  // nombrar) y "Desde 3 años" (entender ordenes, clasificar, buscar). Solo se
  // ven las tarjetas del grupo elegido; la eleccion se recuerda.
  var EDAD_KEY = "loganpedia_edad";
  var edadBtns = document.querySelectorAll(".edad-btn");
  function aplicarEdad(edad) {
    document.querySelectorAll(".home-card[data-edad]").forEach(function (c) {
      c.hidden = c.getAttribute("data-edad") !== edad;
    });
    edadBtns.forEach(function (b) {
      var activo = b.getAttribute("data-edad") === edad;
      b.classList.toggle("active", activo);
      b.setAttribute("aria-pressed", activo ? "true" : "false");
    });
  }
  edadBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      var edad = b.getAttribute("data-edad");
      try { localStorage.setItem(EDAD_KEY, edad); } catch (e) {}
      aplicarEdad(edad);
    });
  });
  (function () {
    var edad = "3";
    try { edad = localStorage.getItem(EDAD_KEY) || "3"; } catch (e) {}
    aplicarEdad(edad === "2" ? "2" : "3");
  })();

  // ---------- VOZ ----------
  var spanishVoice = null;
  function pickVoice() {
    var voices = window.speechSynthesis.getVoices();
    var esVoices = voices.filter(function (v) { return v.lang === "es-ES"; });
    if (!esVoices.length) {
      esVoices = voices.filter(function (v) { return v.lang && v.lang.indexOf("es") === 0; });
    }
    // Confirmado en el iPad del usuario: las voces "de Siri" (ej. "Voz 2 de Siri"
    // elegida en Ajustes) NO se exponen a las paginas web via speechSynthesis,
    // asi que no se pueden usar aqui aunque el sistema las use en otros sitios.
    // Las es-ES que si llegan a la web incluyen voces "de personaje"/efecto que
    // trae iOS desde hace anios (Shelley, Grandma, Grandpa, Rocko, Sandy, Flo,
    // Eddy, Reed...), pensadas para gracietas, no para narrar. "Monica" es la
    // unica voz seria de ese lote, asi que se prioriza por nombre explicitamente.
    var goodNames = /^m[oó]nica$/i;
    var quality = /enhanced|premium|mejorad|neural/i;
    spanishVoice =
      esVoices.find(function (v) { return goodNames.test(v.name); }) ||
      esVoices.find(function (v) { return quality.test(v.name); }) ||
      esVoices[0] ||
      null;
  }
  if ("speechSynthesis" in window) {
    pickVoice();
    window.speechSynthesis.onvoiceschanged = pickVoice;
  }

  // alTerminar (opcional) se llama una sola vez cuando la voz acaba (o falla, o
  // se corta, o no hay voz). La referencia en utterActual evita que Chrome
  // recoja el objeto antes de tiempo y no lance nunca el "end".
  var utterActual = null;
  function speak(text, alTerminar) {
    var hecho = false;
    function fin() {
      if (hecho || !alTerminar) return;
      hecho = true;
      alTerminar();
    }
    if (!("speechSynthesis" in window)) { setTimeout(fin, 0); return; }
    window.speechSynthesis.cancel();
    if (state.muted) { setTimeout(fin, 0); return; }
    var utter = new SpeechSynthesisUtterance(text);
    utter.lang = "es-ES";
    if (spanishVoice) utter.voice = spanishVoice;
    utter.rate = 0.85;
    utter.pitch = 1.15;
    utter.onend = fin;
    utter.onerror = fin;
    utterActual = utter;
    window.speechSynthesis.speak(utter);
  }

  // ---------- SONIDOS REALES (audio) ----------
  // Un unico elemento Audio reutilizado: iOS solo deja reproducir sin gesto del
  // usuario en un elemento que ya se haya "desbloqueado" con un toque, asi que
  // crear un Audio nuevo por ronda impedia el autoplay de las rondas siguientes.
  var soundAudio = new Audio();
  function stopSound() {
    soundAudio.pause();
  }
  function playSound(filename) {
    stopSound();
    if (state.muted) return;
    soundAudio.src = "assets/sounds/" + filename;
    soundAudio.currentTime = 0;
    soundAudio.play().catch(function () {});
  }

  // ---------- SILENCIO ----------
  var muteButtons = document.querySelectorAll(".mute-toggle");

  function renderMuteButtons() {
    muteButtons.forEach(function (btn) {
      btn.textContent = state.muted ? "🔇" : "🔊";
      btn.classList.toggle("is-muted", state.muted);
      btn.setAttribute("aria-pressed", state.muted ? "true" : "false");
      btn.setAttribute("aria-label", state.muted ? "Activar sonido" : "Silenciar sonido");
    });
  }
  renderMuteButtons();

  muteButtons.forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      state.muted = !state.muted;
      if (state.muted) { window.speechSynthesis.cancel(); stopSound(); }
      try {
        localStorage.setItem("loganpedia-muted", state.muted ? "1" : "0");
      } catch (err) {}
      renderMuteButtons();
    });
  });

  // ---------- ORDEN DIARIO ----------
  // Cada dia (fecha local) todas las listas se barajan con una semilla distinta:
  // mismo orden durante todo el dia, orden nuevo al dia siguiente, sin servidor.
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function seededRandom(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffleDailyList(arr, key) {
    var d = new Date();
    var day = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    var rnd = seededRandom(hashStr(key + "|" + day));
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
  }
  function shuffleContentDaily(data) {
    shuffleDailyList(data.sentences, "frases");
    shuffleDailyList(data.conceptos, "conceptos");
    Object.keys(data.letters).forEach(function (l) {
      shuffleDailyList(data.letters[l].facil, "letra-" + l + "-facil");
      shuffleDailyList(data.letters[l].dificil, "letra-" + l + "-dificil");
    });
  }

  // ---------- CARGA DE CONTENIDO ----------
  fetch("content/content.json", { cache: "no-cache" })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      state.content = data;
      shuffleContentDaily(data);
      buildFraseScreen();
      buildLetrasGrid();
      buildLibreBank();
      buildCapitulosScreen();
      buildConceptosScreen();
    })
    .catch(function (err) {
      console.error("No se pudo cargar el contenido", err);
    });

  // ---------- FRASES SIMPLES ----------
  var fraseTextEl = document.getElementById("frase-text");
  var fraseDotsEl = document.getElementById("frase-dots");
  var fraseVideoEl = document.getElementById("frase-video");
  var fraseVideoWrapEl = document.getElementById("frase-video-wrap");

  function renderFrase() {
    var s = state.content.sentences[state.fraseIndex];
    fraseTextEl.textContent = s.text;

    var src = "assets/videos/" + s.video;
    if (fraseVideoEl.getAttribute("src") !== src) {
      fraseVideoEl.setAttribute("src", src);
    }
    fraseVideoEl.play().catch(function () {});

    fraseDotsEl.innerHTML = "";
    state.content.sentences.forEach(function (_, i) {
      var dot = document.createElement("span");
      dot.className = "dot" + (i === state.fraseIndex ? " active" : "");
      fraseDotsEl.appendChild(dot);
    });
  }

  fraseVideoWrapEl.addEventListener("click", function () {
    speak(state.content.sentences[state.fraseIndex].text);
  });

  function buildFraseScreen() {
    state.fraseIndex = 0;
    renderFrase();
  }

  document.getElementById("frase-prev").addEventListener("click", function () {
    var n = state.content.sentences.length;
    state.fraseIndex = (state.fraseIndex - 1 + n) % n;
    renderFrase();
  });
  document.getElementById("frase-next").addEventListener("click", function () {
    var n = state.content.sentences.length;
    state.fraseIndex = (state.fraseIndex + 1) % n;
    renderFrase();
  });
  // ---------- FRASE LIBRE ----------
  var libreBankEl = document.getElementById("libre-bank");
  var librePizarraEl = document.getElementById("libre-pizarra");
  var libreSeleccion = [];

  function buildLibreBank() {
    libreBankEl.innerHTML = "";
    state.content.libre_bank.forEach(function (w) {
      var btn = document.createElement("button");
      btn.className = "libre-bank-item";
      btn.innerHTML =
        '<img src="assets/pictos/' + w.file + '" alt="' + w.word + '">' +
        "<span>" + w.word + "</span>";
      btn.addEventListener("click", function () {
        libreSeleccion.push(w);
        renderLibrePizarra();
        speak(w.word);
      });
      libreBankEl.appendChild(btn);
    });
  }

  function renderLibrePizarra() {
    librePizarraEl.innerHTML = "";
    if (libreSeleccion.length === 0) {
      var vacio = document.createElement("p");
      vacio.className = "libre-vacio";
      vacio.id = "libre-vacio";
      vacio.textContent = "Toca los dibujos para hacer tu frase";
      librePizarraEl.appendChild(vacio);
      return;
    }
    libreSeleccion.forEach(function (w, i) {
      var chip = document.createElement("div");
      chip.className = "libre-chip";
      chip.innerHTML =
        '<img src="assets/pictos/' + w.file + '" alt="' + w.word + '">' +
        "<span>" + w.word + "</span>";
      chip.addEventListener("click", function () {
        libreSeleccion.splice(i, 1);
        renderLibrePizarra();
      });
      librePizarraEl.appendChild(chip);
    });
  }

  document.getElementById("libre-borrar").addEventListener("click", function () {
    libreSeleccion = [];
    renderLibrePizarra();
    window.speechSynthesis.cancel();
  });
  document.getElementById("libre-leer").addEventListener("click", function () {
    if (libreSeleccion.length === 0) return;
    speak(libreSeleccion.map(function (w) { return w.word; }).join(" "));
  });

  // ---------- SONIDOS: CAPITULOS ----------
  var capitulosCardsEl = document.getElementById("capitulos-cards");
  var sonidosTituloEl = document.getElementById("sonidos-titulo");

  function buildCapitulosScreen() {
    capitulosCardsEl.innerHTML = "";
    state.content.sonidos.capitulos.forEach(function (cap, i) {
      var btn = document.createElement("button");
      btn.className = "capitulo-card";
      btn.setAttribute("data-go", "sonidos");
      btn.setAttribute("data-capitulo", i);
      btn.innerHTML =
        '<span class="capitulo-emoji" aria-hidden="true">' + cap.emoji + "</span>" +
        '<span class="capitulo-num">Capítulo ' + (i + 1) + "</span>" +
        '<span class="capitulo-titulo">' + cap.titulo + "</span>";
      capitulosCardsEl.appendChild(btn);
    });
  }

  // ---------- SONIDOS ----------
  var sonidoPlayEl = document.getElementById("sonido-play");
  var sonidosOpcionesEl = document.getElementById("sonidos-opciones");
  var sonidosFeedbackEl = document.getElementById("sonidos-feedback");
  var sonidoActual = null;
  var sonidoAnteriorWord = null;
  var sonidosBloqueado = false;

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function nextSonidoRound() {
    if (!state.content) return;
    sonidosBloqueado = false;
    sonidosFeedbackEl.textContent = "";
    var cap = state.content.sonidos.capitulos[state.sonidoCapitulo];
    sonidosTituloEl.textContent = cap.emoji + " " + cap.titulo;
    var banco = cap.items;
    var candidatos = banco.filter(function (s) { return s.word !== sonidoAnteriorWord; });
    sonidoActual = candidatos[Math.floor(Math.random() * candidatos.length)];
    sonidoAnteriorWord = sonidoActual.word;

    var distractores = shuffle(banco.filter(function (s) { return s.word !== sonidoActual.word; })).slice(0, 2);
    var opciones = shuffle([sonidoActual].concat(distractores));

    sonidosOpcionesEl.innerHTML = "";
    opciones.forEach(function (op) {
      var btn = document.createElement("button");
      btn.className = "sonido-opcion";
      btn.innerHTML =
        '<img src="assets/pictos/' + op.file + '" alt="' + op.word + '">' +
        "<span>" + op.word + "</span>";
      btn.addEventListener("click", function () {
        if (sonidosBloqueado) return;
        if (op.word === sonidoActual.word) {
          sonidosBloqueado = true;
          btn.classList.add("correcta");
          sonidosFeedbackEl.textContent = "¡Muy bien! Es " + op.word;
          speak("¡Muy bien! " + op.word);
          setTimeout(nextSonidoRound, 2200);
        } else {
          btn.classList.add("incorrecta");
          speak("Inténtalo otra vez");
          setTimeout(function () { btn.classList.remove("incorrecta"); }, 700);
        }
      });
      sonidosOpcionesEl.appendChild(btn);
    });

    playSound(sonidoActual.sound);
  }

  sonidoPlayEl.addEventListener("click", function () {
    if (sonidoActual) playSound(sonidoActual.sound);
  });

  // ---------- DOBBLE ----------
  // Dos tarjetas con N dibujos cada una y exactamente UNO en comun: el nino toca
  // el repetido. Empieza con 4 por tarjeta y sube 1 por ronda hasta 7.
  var DOBBLE_MIN = 4;
  var DOBBLE_MAX = 7;
  // Casi iguales entre si: si coincidieran en una ronda el juego seria injusto.
  var DOBBLE_EXCLUIDOS = ["coche de carreras", "tranvía", "lancha"];
  var DOBBLE_TAM = { 4: 34, 5: 31, 6: 28, 7: 25 };
  var dobbleCardsEl = document.getElementById("dobble-cards");
  var dobbleFeedbackEl = document.getElementById("dobble-feedback");
  var dobbleNivelesEl = document.getElementById("dobble-niveles");
  var dobbleRonda = 0;
  var dobbleComun = null;
  var dobbleBloqueado = false;

  function dobblePool() {
    var vistos = {};
    var pool = [];
    state.content.sonidos.capitulos.forEach(function (cap) {
      cap.items.forEach(function (it) {
        if (vistos[it.word] || DOBBLE_EXCLUIDOS.indexOf(it.word) >= 0) return;
        vistos[it.word] = true;
        pool.push({ word: it.word, file: it.file });
      });
    });
    return pool;
  }

  // Posiciones (en % de la tarjeta, centro del dibujo) en anillo; con 7 el septimo va en el centro.
  function dobbleLayout(n) {
    var s = DOBBLE_TAM[n];
    var enAnillo = n === 7 ? 6 : n;
    var r = 50 - s / 2 - 3;
    var off = Math.random() * Math.PI * 2;
    var pos = [];
    for (var i = 0; i < enAnillo; i++) {
      var a = off + (i * 2 * Math.PI) / enAnillo;
      pos.push({ x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a), s: s });
    }
    if (n === 7) pos.push({ x: 50, y: 50, s: s });
    return shuffle(pos);
  }

  function dobbleCard(items, n) {
    var card = document.createElement("div");
    card.className = "dobble-card";
    var pos = dobbleLayout(n);
    items.forEach(function (it, i) {
      var p = pos[i];
      var btn = document.createElement("button");
      btn.className = "dobble-item";
      btn.setAttribute("data-word", it.word);
      btn.setAttribute("aria-label", it.word);
      btn.style.width = p.s + "%";
      btn.style.height = p.s + "%";
      btn.style.left = p.x - p.s / 2 + "%";
      btn.style.top = p.y - p.s / 2 + "%";
      var img = document.createElement("img");
      img.src = "assets/pictos/" + it.file;
      img.alt = "";
      img.style.transform = "rotate(" + Math.round(Math.random() * 50 - 25) + "deg)";
      btn.appendChild(img);
      btn.addEventListener("click", function () { dobbleToque(btn, it); });
      card.appendChild(btn);
    });
    return card;
  }

  function renderDobble() {
    var n = Math.min(DOBBLE_MAX, DOBBLE_MIN + dobbleRonda);
    var pool = shuffle(dobblePool());
    var previo = dobbleComun ? dobbleComun.word : null;
    var comun = pool.filter(function (it) { return it.word !== previo; })[0];
    var resto = pool.filter(function (it) { return it.word !== comun.word; });
    var a = shuffle([comun].concat(resto.slice(0, n - 1)));
    var b = shuffle([comun].concat(resto.slice(n - 1, 2 * (n - 1))));
    dobbleComun = comun;
    dobbleBloqueado = false;
    dobbleFeedbackEl.textContent = "";
    dobbleCardsEl.innerHTML = "";
    dobbleCardsEl.appendChild(dobbleCard(a, n));
    dobbleCardsEl.appendChild(dobbleCard(b, n));

    dobbleNivelesEl.innerHTML = "";
    for (var lvl = DOBBLE_MIN; lvl <= DOBBLE_MAX; lvl++) {
      var dot = document.createElement("span");
      dot.className = "dot" + (lvl <= n ? " active" : "");
      dobbleNivelesEl.appendChild(dot);
    }
  }

  function dobbleToque(btn, it) {
    if (dobbleBloqueado) return;
    if (it.word === dobbleComun.word) {
      dobbleBloqueado = true;
      dobbleCardsEl.querySelectorAll('.dobble-item[data-word="' + it.word + '"]').forEach(function (el) {
        el.classList.add("correcta");
      });
      dobbleFeedbackEl.textContent = "¡Muy bien! " + it.word;
      speak("¡Muy bien! " + it.word);
      dobbleRonda++;
      setTimeout(renderDobble, 2600);
    } else {
      btn.classList.remove("incorrecta");
      void btn.offsetWidth;
      btn.classList.add("incorrecta");
      speak("Inténtalo otra vez");
    }
  }

  function startDobble() {
    if (!state.content) return;
    dobbleRonda = 0;
    dobbleComun = null;
    renderDobble();
  }

  // ---------- COMPRENSION ----------
  // Arrastrar cada dibujo a su carpeta. Hay 7 carpetas (animales, transportes,
  // comidas, ropa, cuerpo, casa, juguetes) pero en cada ronda salen solo 3, rotando.
  // Rondas de COMP_POR_RONDA dibujos: al acertar, el dibujo entra en la carpeta y
  // su hueco se queda vacio; al guardar los 8 sale una ronda nueva. Si falla, vuelve.
  var COMP_POR_RONDA = 8;
  var COMP_CARPETAS_POR_RONDA = 3;
  var OCULTAR_NOMBRES_KEY = "loganpedia_ocultar_nombres";
  var compObjetosEl = document.getElementById("comp-objetos");
  var compCarpetasEl = document.getElementById("comp-carpetas");
  var compFeedbackEl = document.getElementById("comp-feedback");
  var compRestantes = 0;
  var compCats = {};
  var compMazos = {};
  var compPartida = 0;
  var compUltimaRonda = {};
  var compCuenta = {};          // dibujos guardados por carpeta (se ven en el globito)
  var compMazoCats = [];
  var compCatsAnteriores = [];

  // Area para papas: ocultar el nombre escrito de los dibujos (asi tiene que
  // reconocer el dibujo, no leer).
  function ocultarNombres() {
    try { return localStorage.getItem(OCULTAR_NOMBRES_KEY) === "1"; } catch (e) { return false; }
  }
  function aplicarOcultarNombres() {
    screens.comprension.classList.toggle("sin-nombres", ocultarNombres());
  }
  aplicarOcultarNombres();

  function startComprension() {
    if (!state.content) return;
    compCats = {};
    compMazos = {};
    compCuenta = {};
    compMazoCats = [];
    compCatsAnteriores = [];
    state.content.comprension.forEach(function (cat) { compCats[cat.id] = cat; });
    aplicarOcultarNombres();
    compNuevaRonda();
  }

  // 3 carpetas por ronda sacadas de un mazo barajado, evitando las de la ronda
  // anterior mientras se pueda: asi van saliendo todas por turnos.
  function compElegirCats() {
    var ids = state.content.comprension.map(function (c) { return c.id; });
    var n = Math.min(COMP_CARPETAS_POR_RONDA, ids.length);
    var elegidas = [];
    for (var vuelta = 0; vuelta < 3 && elegidas.length < n; vuelta++) {
      if (!compMazoCats.length) compMazoCats = shuffle(ids);
      for (var i = 0; i < compMazoCats.length && elegidas.length < n; i++) {
        var id = compMazoCats[i];
        if (elegidas.indexOf(id) >= 0) continue;
        if (vuelta < 2 && compCatsAnteriores.indexOf(id) >= 0) continue;
        elegidas.push(id);
        compMazoCats.splice(i, 1);
        i--;
      }
      if (elegidas.length < n) {
        compMazoCats = shuffle(ids.filter(function (id) { return elegidas.indexOf(id) < 0; }));
      }
    }
    compCatsAnteriores = elegidas;
    // Siempre en el mismo orden (el del contenido) para que no bailen de sitio.
    return ids.filter(function (id) { return elegidas.indexOf(id) >= 0; }).map(function (id) { return compCats[id]; });
  }

  function compPintarCarpetas(cats) {
    compCarpetasEl.innerHTML = "";
    cats.forEach(function (cat) {
      var carpeta = document.createElement("div");
      carpeta.className = "comp-carpeta entra";
      carpeta.setAttribute("data-cat", cat.id);
      carpeta.innerHTML =
        '<span class="comp-carpeta-emoji" aria-hidden="true">' + cat.emoji + "</span>" +
        '<span class="comp-carpeta-titulo">' + cat.titulo + "</span>" +
        '<span class="comp-badge">' + (compCuenta[cat.id] || 0) + "</span>";
      carpeta.addEventListener("animationend", function (e) {
        if (e.animationName === "comp-entra") carpeta.classList.remove("entra");
      });
      compCarpetasEl.appendChild(carpeta);
    });
  }

  // Mazos barajados por categoria (y por grupo granja/selva en animales): se van
  // sacando sin repetir hasta agotarse, y entonces se vuelven a barajar.
  function compSacar(clave, filtro, enRonda) {
    if (!compMazos[clave] || !compMazos[clave].length) {
      compMazos[clave] = shuffle(filtro());
    }
    for (var intento = 0; intento < 2; intento++) {
      var mazo = compMazos[clave];
      for (var i = 0; i < mazo.length; i++) {
        if (!enRonda[mazo[i].word]) return mazo.splice(i, 1)[0];
      }
      // Lo que queda del mazo ya esta en esta ronda o en la anterior: rebarajar.
      compMazos[clave] = shuffle(filtro());
    }
    return compMazos[clave].shift();
  }

  function compNuevaRonda() {
    compPartida++;
    var cats = compElegirCats();
    compPintarCarpetas(cats);
    // 8 = 3 + 3 + 2, repartidos al azar entre las tres categorias.
    var cuantos = shuffle([3, 3, 2]);
    // Se evitan tambien los de la ronda anterior: al rebarajar un mazo pequeno
    // (aves = 6) podia repetirse un dibujo en dos rondas seguidas.
    var enRonda = {};
    Object.keys(compUltimaRonda).forEach(function (w) { enRonda[w] = true; });
    var ronda = [];
    cats.forEach(function (cat, ci) {
      var grupos = {};
      cat.items.forEach(function (it) { if (it.grupo) grupos[it.grupo] = true; });
      var listaGrupos = shuffle(Object.keys(grupos));
      for (var k = 0; k < cuantos[ci]; k++) {
        var it;
        if (listaGrupos.length) {
          // Animales: alternar granja/selva para que salgan mitad y mitad.
          var g = listaGrupos[k % listaGrupos.length];
          it = compSacar(cat.id + ":" + g, function () {
            return cat.items.filter(function (x) { return x.grupo === g; });
          }, enRonda);
        } else {
          it = compSacar(cat.id, function () { return cat.items; }, enRonda);
        }
        enRonda[it.word] = true;
        ronda.push({ word: it.word, frase: it.frase, file: it.file, cat: cat.id });
      }
    });
    compUltimaRonda = {};
    ronda.forEach(function (it) { compUltimaRonda[it.word] = true; });
    ronda = shuffle(ronda);
    compRestantes = ronda.length;
    compFeedbackEl.textContent = "";
    compObjetosEl.innerHTML = "";
    ronda.forEach(function (item) {
      var slot = document.createElement("div");
      slot.className = "comp-slot";
      compObjetosEl.appendChild(slot);
      compPonerDibujo(slot, item);
    });
  }

  function compPonerDibujo(slot, item) {
    var el = document.createElement("div");
    el.className = "comp-obj entra";
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", item.word);
    el.innerHTML = '<img src="assets/pictos/' + item.file + '" alt=""><span>' + item.word + "</span>";
    el.addEventListener("animationend", function () { el.classList.remove("entra"); });
    slot.appendChild(el);
    compArrastrable(el, item);
  }

  function compCarpetaEn(x, y) {
    var carpetas = compCarpetasEl.querySelectorAll(".comp-carpeta");
    for (var i = 0; i < carpetas.length; i++) {
      var r = carpetas[i].getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return carpetas[i];
    }
    return null;
  }

  function compMarcarEncima(carpeta) {
    compCarpetasEl.querySelectorAll(".comp-carpeta").forEach(function (c) {
      c.classList.toggle("encima", c === carpeta);
    });
  }

  function compRepetirAnimacion(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // Motor de arrastre comun (Comprension y "Escucha y haz").
  // Touch Events + raton (no Pointer Events): en iOS, Pointer Events cancelaba
  // los gestos largos (ver Area para papas); touchmove con preventDefault no.
  // Solo se bloquea el gesto sobre el propio dibujo: el resto de la pantalla
  // sigue pudiendo hacer scroll.
  //   o.zonaEn(x, y) -> zona bajo el dedo (o null)
  //   o.marcar(zona) -> resaltar la zona mientras se arrastra encima
  //   o.tap()        -> toque sin arrastrar
  //   o.soltar(zona, x, y) -> se suelta tras arrastrar (zona puede ser null)
  //   o.puede()      -> opcional; false = no se deja coger ahora
  function hacerArrastrable(el, o) {
    var x0 = 0, y0 = 0, activo = false, movido = false, toqueId = null;

    function inicio(x, y) {
      if (el.classList.contains("colocado")) return false;
      if (o.puede && !o.puede()) return false;
      activo = true;
      movido = false;
      x0 = x;
      y0 = y;
      el.classList.remove("entra");
      el.style.transition = "none";
      el.classList.add("arrastrando");
      return true;
    }
    function mover(x, y) {
      if (!activo) return;
      var dx = x - x0, dy = y - y0;
      if (Math.abs(dx) + Math.abs(dy) > 8) movido = true;
      el.style.transform = "translate(" + dx + "px," + dy + "px) scale(1.12)";
      o.marcar(o.zonaEn(x, y));
    }
    function fin(x, y) {
      if (!activo) return;
      activo = false;
      el.classList.remove("arrastrando");
      o.marcar(null);
      if (!movido) {
        volverASuSitio(el);
        o.tap();
        return;
      }
      o.soltar(o.zonaEn(x, y), x, y);
    }

    function toque(e, id) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === id) return e.changedTouches[i];
      }
      return null;
    }
    el.addEventListener("touchstart", function (e) {
      if (activo) return;
      e.preventDefault();
      var t = e.changedTouches[0];
      toqueId = t.identifier;
      inicio(t.clientX, t.clientY);
    }, { passive: false });
    el.addEventListener("touchmove", function (e) {
      var t = toque(e, toqueId);
      if (!t) return;
      e.preventDefault();
      mover(t.clientX, t.clientY);
    }, { passive: false });
    el.addEventListener("touchend", function (e) {
      var t = toque(e, toqueId);
      if (t) fin(t.clientX, t.clientY);
    });
    el.addEventListener("touchcancel", function (e) {
      var t = toque(e, toqueId);
      if (t) fin(x0, y0);
    });

    el.addEventListener("mousedown", function (e) {
      e.preventDefault();
      if (!inicio(e.clientX, e.clientY)) return;
      function onMove(ev) { mover(ev.clientX, ev.clientY); }
      function onUp(ev) {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        fin(ev.clientX, ev.clientY);
      }
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  function volverASuSitio(el) {
    el.style.transition = "transform 0.4s cubic-bezier(0.3, 1.4, 0.5, 1)";
    el.style.transform = "translate(0px, 0px) scale(1)";
  }

  // Lleva el dibujo (ya arrastrado) hasta el centro de "destino" encogiendose.
  function encogerHacia(el, destino) {
    var re = el.getBoundingClientRect();
    var rc = destino.getBoundingClientRect();
    var actual = new DOMMatrix(getComputedStyle(el).transform);
    var dx = actual.m41 + (rc.left + rc.width / 2) - (re.left + re.width / 2);
    var dy = actual.m42 + (rc.top + rc.height / 2) - (re.top + re.height / 2);
    el.style.transition = "transform 0.35s ease-in, opacity 0.35s ease-in";
    el.style.transform = "translate(" + dx + "px," + dy + "px) scale(0.2)";
    el.style.opacity = "0";
  }

  function compArrastrable(el, item) {
    hacerArrastrable(el, {
      zonaEn: compCarpetaEn,
      marcar: compMarcarEncima,
      tap: function () { speak(item.word); },
      soltar: function (carpeta) {
        if (carpeta && carpeta.getAttribute("data-cat") === item.cat) {
          compAcierto(el, item, carpeta);
        } else {
          volverASuSitio(el);
          if (carpeta) {
            compRepetirAnimacion(carpeta, "mal");
            speak("Inténtalo otra vez");
            registrarJuego("comprension", false);
          }
        }
      },
    });
  }

  function compAcierto(el, item, carpeta) {
    var partida = compPartida;
    el.classList.add("colocado");
    encogerHacia(el, carpeta);

    var badge = carpeta.querySelector(".comp-badge");
    compCuenta[item.cat] = (compCuenta[item.cat] || 0) + 1;
    badge.textContent = String(compCuenta[item.cat]);
    registrarJuego("comprension", true);
    compRepetirAnimacion(carpeta, "bien");

    var frase = item.frase.charAt(0).toUpperCase() + item.frase.slice(1);
    var texto = "¡Muy bien! " + frase + " " + compCats[item.cat].es;
    compFeedbackEl.textContent = texto;
    speak(texto);

    compRestantes--;
    var slot = el.parentNode;
    setTimeout(function () {
      if (partida !== compPartida) return;
      slot.innerHTML = "";
    }, 400);

    if (compRestantes === 0) {
      setTimeout(function () {
        if (partida !== compPartida) return;
        compFeedbackEl.textContent = "¡Lo has conseguido! 🎉";
        speak("¡Lo has conseguido!");
      }, 2800);
      setTimeout(function () {
        if (partida !== compPartida) return;
        compNuevaRonda();
      }, 5000);
    }
  }

  // ---------- ESCUCHA Y HAZ ----------
  // Juegos de arrastrar en los que la orden llega SOLO por voz (sin nombres
  // escritos): hay que escuchar para acertar. Motor comun: orden + boton para
  // repetirla, repeticion automatica si no toca nada, niveles automaticos,
  // celebracion al acertar y estadisticas para el Area para papas.
  var EH_SUBIR = 3;          // aciertos seguidos para subir de nivel
  var EH_BAJAR = 3;          // fallos seguidos en una orden: la siguiente ronda baja de nivel
  var EH_ESPERA = 8000;      // ms sin tocar nada -> se repite la orden sola
  var EH_REPETICIONES = 3;   // repeticiones automaticas como maximo (luego espera al nino)
  var EH_PISTA = 2;          // fallos en la misma orden -> el dibujo/zona correcta se mueve un poco
  var EH_STATS_KEY = "loganpedia_juegos_stats";
  var EH_VOZ_TRAS_SONIDO = 350; // ms entre el sonido de acierto y la frase
  var EH_PAUSA_TRAS_FRASE = 500; // ms entre que acaba la frase y sale lo siguiente (max. 1 s, se desespera)

  var EH_JUEGOS = [
    { id: "mete", titulo: "Mete el…", emoji: "📦", niveles: 3, ronda: meteRonda },
    { id: "donde", titulo: "¿Dónde lo pongo?", emoji: "🛏️", niveles: 3, ronda: dondeRonda },
    { id: "apila", titulo: "Encima y debajo", emoji: "🐒", niveles: 3, ronda: apilaRonda },
    { id: "cual", titulo: "¿Cuál es?", emoji: "🎨", niveles: 4, ronda: cualRonda },
    { id: "sirve", titulo: "¿Para qué sirve?", emoji: "🥄", niveles: 3, ronda: sirveRonda },
    { id: "parejas", titulo: "Parejas", emoji: "🧩", niveles: 3, ronda: parejasRonda },
    { id: "quien", titulo: "¿Quién lo hace?", emoji: "🙋", niveles: 2, ronda: quienRonda },
  ];

  var ehCardsEl = document.getElementById("escucha-cards");
  var ehStageEl = document.getElementById("eh-stage");
  var ehFeedbackEl = document.getElementById("eh-feedback");
  var ehNivelesEl = document.getElementById("eh-niveles");
  var ehTituloEl = document.getElementById("eh-titulo");
  var ehRepetirEl = document.getElementById("eh-repetir");
  var eh = {
    juego: null, nivel: 0, racha: 0, fallosSeguidos: 0, fallosOrden: 0, bajar: false,
    orden: "", partida: 0, bloqueado: false, timer: null, repeticiones: 0, ayuda: null,
  };
  var ehMazos = {};

  function capitalizar(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function cargarStatsJuegos() {
    try { return JSON.parse(localStorage.getItem(EH_STATS_KEY)) || {}; } catch (e) { return {}; }
  }
  function registrarJuego(id, ok) {
    try {
      var s = cargarStatsJuegos();
      s[id] = s[id] || { aciertos: 0, fallos: 0 };
      s[id][ok ? "aciertos" : "fallos"]++;
      localStorage.setItem(EH_STATS_KEY, JSON.stringify(s));
    } catch (e) {}
  }

  function buildEscuchaMenu() {
    ehCardsEl.innerHTML = "";
    EH_JUEGOS.forEach(function (j, i) {
      var btn = document.createElement("button");
      btn.className = "capitulo-card eh-card";
      btn.setAttribute("data-go", "escucha");
      btn.setAttribute("data-juego", j.id);
      btn.innerHTML =
        '<span class="capitulo-emoji" aria-hidden="true">' + j.emoji + "</span>" +
        '<span class="capitulo-num">Juego ' + (i + 1) + "</span>" +
        '<span class="capitulo-titulo">' + j.titulo + "</span>";
      ehCardsEl.appendChild(btn);
    });
  }

  // Saca n elementos distintos de "lista" con un mazo barajado por juego, para
  // que vayan rotando todos antes de repetir y no se repitan en rondas seguidas.
  function ehSacar(clave, lista, n, claveDe) {
    claveDe = claveDe || function (x) { return x.word; };
    var m = ehMazos[clave] || (ehMazos[clave] = { mazo: [], ultima: {} });
    var out = [], usados = {};
    for (var vuelta = 0; out.length < n && vuelta < 3; vuelta++) {
      if (!m.mazo.length) m.mazo = shuffle(lista);
      for (var i = 0; i < m.mazo.length && out.length < n; i++) {
        var k = claveDe(m.mazo[i]);
        if (usados[k] || (vuelta < 2 && m.ultima[k])) continue;
        usados[k] = true;
        out.push(m.mazo.splice(i, 1)[0]);
        i--;
      }
      if (out.length < n) {
        m.mazo = shuffle(lista.filter(function (x) { return !usados[claveDe(x)]; }));
      }
    }
    m.ultima = usados;
    return out;
  }

  function ehStart(id) {
    if (!state.content) return;
    eh.juego = EH_JUEGOS.filter(function (j) { return j.id === id; })[0];
    if (!eh.juego) return;
    eh.nivel = 0;
    eh.racha = 0;
    eh.fallosSeguidos = 0;
    eh.bajar = false;
    ehTituloEl.textContent = eh.juego.emoji + " " + eh.juego.titulo;
    ehNuevaRonda();
  }

  function ehNuevaRonda() {
    eh.partida++;
    clearTimeout(eh.timer);
    eh.bloqueado = false;
    eh.fallosOrden = 0;
    eh.ayuda = null;
    eh.orden = "";
    ehFeedbackEl.textContent = "";
    ehStageEl.innerHTML = "";
    ehStageEl.className = "eh-stage eh-" + eh.juego.id;
    ehPintarNiveles();
    eh.juego.ronda(eh.nivel);
  }

  function ehPintarNiveles(sube) {
    ehNivelesEl.innerHTML = "";
    for (var i = 0; i < eh.juego.niveles; i++) {
      var dot = document.createElement("span");
      dot.className = "dot" + (i <= eh.nivel ? " active" : "") + (sube && i === eh.nivel ? " nuevo" : "");
      ehNivelesEl.appendChild(dot);
    }
  }

  function ehOrden(texto) {
    eh.orden = texto;
    eh.repeticiones = 0;
    ehDecir(texto);
  }
  function ehDecir(texto) {
    speak(texto);
    ehEsperar(texto);
  }
  // Si pasan EH_ESPERA ms (mas lo que tarda en decirse la frase) sin tocar nada,
  // se repite la orden. Cualquier toque en la pantalla reinicia la cuenta.
  function ehEsperar(texto) {
    clearTimeout(eh.timer);
    var p = eh.partida;
    eh.timer = setTimeout(function () {
      if (p !== eh.partida || eh.bloqueado || !eh.orden) return;
      if (!screens.escucha.classList.contains("active")) return;
      if (eh.repeticiones >= EH_REPETICIONES) return;
      eh.repeticiones++;
      ehDecir(eh.orden);
    }, EH_ESPERA + (texto ? texto.length * 70 : 0));
  }
  function ehActividad() {
    if (!eh.orden || eh.bloqueado) return;
    eh.repeticiones = 0;
    ehEsperar("");
  }
  function ehParar() {
    clearTimeout(eh.timer);
    eh.partida++;
  }

  function ehCelebrar() {
    var fiesta = document.createElement("div");
    fiesta.className = "eh-fiesta";
    var emojis = ["⭐", "🎉", "✨", "⭐", "🌟", "🎈", "⭐", "✨"];
    emojis.forEach(function (e, i) {
      var s = document.createElement("span");
      var ang = (i / emojis.length) * Math.PI * 2;
      s.textContent = e;
      s.style.setProperty("--dx", Math.round(Math.cos(ang) * 130) + "px");
      s.style.setProperty("--dy", Math.round(Math.sin(ang) * 110) + "px");
      fiesta.appendChild(s);
    });
    ehStageEl.appendChild(fiesta);
    setTimeout(function () { if (fiesta.parentNode) fiesta.parentNode.removeChild(fiesta); }, 1400);
  }

  // Acierto que completa la orden: sonido, celebracion, frase completa y
  // siguiente ronda (subiendo de nivel tras EH_SUBIR aciertos seguidos).
  function ehAcierto(frase) {
    eh.bloqueado = true;
    clearTimeout(eh.timer);
    registrarJuego(eh.juego.id, true);
    eh.racha++;
    eh.fallosSeguidos = 0;
    var texto = "¡Muy bien! " + frase;
    ehFeedbackEl.textContent = texto;
    ehCelebrar();
    playSound("acierto.mp3");
    var p = eh.partida;
    var sube = false;
    if (eh.bajar) {
      if (eh.nivel > 0) eh.nivel--;
      eh.racha = 0;
    } else if (eh.racha >= EH_SUBIR && eh.nivel < eh.juego.niveles - 1) {
      eh.nivel++;
      eh.racha = 0;
      sube = true;
    }
    eh.bajar = false;
    ehDecirYSeguir(texto, p, function () {
      ehNuevaRonda();
      if (sube) ehPintarNiveles(true);
    });
  }

  // Dice la frase de acierto justo despues del sonido y, en cuanto la voz
  // termina, espera EH_PAUSA_TRAS_FRASE y sigue. Antes se esperaba un tiempo
  // fijo largo y el nino perdia el foco. Si la voz no avisa de que ha acabado
  // (pasa en algun navegador), un temporizador de reserva sigue igualmente.
  function ehDecirYSeguir(texto, p, siguiente) {
    var hecho = false;
    // Minimo por si el "end" llega antes de tiempo (Safari a veces lo lanza al
    // instante tras un cancel): asi la orden nueva no pisa el "¡Muy bien!".
    var minimo = Date.now() + (state.muted ? 900 : EH_VOZ_TRAS_SONIDO + texto.length * 45);
    function seguir() {
      if (hecho) return;
      hecho = true;
      clearTimeout(reserva);
      var espera = Math.max(EH_PAUSA_TRAS_FRASE, minimo - Date.now());
      setTimeout(function () { if (p === eh.partida) siguiente(); }, espera);
    }
    var reserva = setTimeout(seguir, EH_VOZ_TRAS_SONIDO + 1200 + texto.length * 75);
    setTimeout(function () {
      if (p === eh.partida) speak(texto, seguir);
    }, EH_VOZ_TRAS_SONIDO);
  }

  // Acierto parcial (orden doble): sonido + "¡Bien!" y se sigue esperando.
  function ehAciertoParcial(nuevaOrden) {
    registrarJuego(eh.juego.id, true);
    eh.fallosSeguidos = 0;
    eh.fallosOrden = 0;
    eh.orden = nuevaOrden;
    eh.repeticiones = 0;
    playSound("acierto.mp3");
    speak("¡Bien!");
    ehEsperar("¡Bien!");
  }

  // Paso intermedio correcto (Parejas): sonido, frase de la relacion y, cuando
  // termina de decirla, la siguiente orden. No cuenta para subir de nivel (eso
  // lo hace la ronda completa).
  function ehPaso(frase, siguienteOrden) {
    eh.bloqueado = true;
    clearTimeout(eh.timer);
    registrarJuego(eh.juego.id, true);
    eh.fallosSeguidos = 0;
    var texto = "¡Muy bien! " + frase;
    ehFeedbackEl.textContent = texto;
    playSound("acierto.mp3");
    var p = eh.partida;
    ehDecirYSeguir(texto, p, function () {
      eh.bloqueado = false;
      eh.fallosOrden = 0;
      ehFeedbackEl.textContent = "";
      ehOrden(siguienteOrden);
    });
  }

  // Fallo: sin penalizacion. El dibujo ya ha vuelto a su sitio; se repite la
  // orden y, si se atasca, se da una pista.
  function ehFallo() {
    registrarJuego(eh.juego.id, false);
    eh.racha = 0;
    eh.fallosSeguidos++;
    eh.fallosOrden++;
    if (eh.fallosSeguidos >= EH_BAJAR) eh.bajar = true;
    eh.repeticiones = 0;
    ehDecir(eh.orden);
    if (eh.fallosOrden >= EH_PISTA && eh.ayuda) eh.ayuda();
  }

  function ehDibujo(it, cls) {
    var el = document.createElement("div");
    el.className = "eh-obj entra" + (cls ? " " + cls : "");
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", "dibujo");
    if (it.svg) {
      // Dibujos propios (¿Cuál es?): el tamaño forma parte de la orden.
      el.innerHTML = it.svg;
      if (it.pequeno) el.classList.add("pequeno");
    } else {
      el.innerHTML = '<img src="assets/pictos/' + it.file + '" alt="">';
    }
    el.addEventListener("animationend", function () { el.classList.remove("entra", "pista", "toque", "mal"); });
    return el;
  }

  function puntoDentro(el, x, y) {
    var r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  // Caja de carton en dos capas (fondo y frente) con lo que se mete en medio:
  // asi los dibujos asoman por arriba como si estuvieran dentro de verdad.
  var SVG_CAJA_FONDO =
    '<svg class="eh-capa" viewBox="0 0 200 170" aria-hidden="true">' +
    '<polygon points="40,64 54,16 146,16 160,64" fill="#B97A3E" stroke="#7A4B22" stroke-width="3" stroke-linejoin="round"/>' +
    '<polygon points="24,64 2,26 58,32 66,64" fill="#C8894A" stroke="#7A4B22" stroke-width="3" stroke-linejoin="round"/>' +
    '<polygon points="134,64 142,32 198,26 176,64" fill="#C8894A" stroke="#7A4B22" stroke-width="3" stroke-linejoin="round"/>' +
    '<rect x="20" y="54" width="160" height="22" rx="4" fill="#5E3A1C"/>' +
    "</svg>";
  var SVG_CAJA_FRENTE =
    '<svg class="eh-capa eh-capa-frente" viewBox="0 0 200 170" aria-hidden="true">' +
    '<rect x="16" y="64" width="168" height="100" rx="8" fill="#E2A968" stroke="#7A4B22" stroke-width="3"/>' +
    '<rect x="88" y="65.5" width="24" height="97" fill="#F3D3A0" opacity="0.75"/>' +
    '<path d="M24 76 H176" stroke="#C98C4D" stroke-width="3" stroke-linecap="round"/>' +
    "</svg>";
  function crearCaja() {
    var caja = document.createElement("div");
    caja.className = "eh-caja";
    caja.innerHTML = SVG_CAJA_FONDO + '<div class="eh-caja-dentro"></div>' + SVG_CAJA_FRENTE;
    return caja;
  }
  function ponerDentro(contenedor, it) {
    var el;
    if (it.svg) {
      el = document.createElement("div");
      el.className = "eh-puesto eh-puesto-svg entra" + (it.pequeno ? " pequeno" : "");
      el.innerHTML = it.svg;
    } else {
      el = document.createElement("img");
      el.className = "eh-puesto entra";
      el.src = "assets/pictos/" + it.file;
      el.alt = "";
    }
    contenedor.appendChild(el);
    return el;
  }

  // ----- Juego 1: "Mete el..." -----
  // Varios dibujos SIN nombre y una caja: solo vale el que dice la voz.
  // Nivel 1: 3 dibujos · Nivel 2: 4 dibujos · Nivel 3: dos ordenes seguidas, en orden.
  var METE_N = [3, 4, 4];
  function meteRonda(nivel) {
    var n = METE_N[nivel];
    var doble = nivel === 2;
    var items = ehSacar("mete", state.content.escucha.mete, n);
    var objetivos = shuffle(items).slice(0, doble ? 2 : 1);
    var pendientes = objetivos.slice();
    var els = {};

    var fila = document.createElement("div");
    fila.className = "eh-fila";
    fila.style.setProperty("--n", n);
    var caja = crearCaja();
    var dentro = caja.querySelector(".eh-caja-dentro");

    items.forEach(function (it) {
      var slot = document.createElement("div");
      slot.className = "eh-slot";
      var el = ehDibujo(it);
      els[it.word] = el;
      slot.appendChild(el);
      fila.appendChild(slot);
      hacerArrastrable(el, {
        puede: function () { return !eh.bloqueado; },
        zonaEn: function (x, y) { return puntoDentro(caja, x, y) ? caja : null; },
        marcar: function (z) { caja.classList.toggle("encima", !!z); },
        tap: function () { compRepetirAnimacion(el, "toque"); },
        soltar: function (z) {
          if (!z) { volverASuSitio(el); return; }
          if (it.word !== pendientes[0].word) {
            volverASuSitio(el);
            compRepetirAnimacion(caja, "mal");
            ehFallo();
            return;
          }
          el.classList.add("colocado");
          encogerHacia(el, dentro);
          setTimeout(function () { ponerDentro(dentro, it); }, 250);
          compRepetirAnimacion(caja, "bien");
          pendientes.shift();
          if (pendientes.length) {
            ehAciertoParcial("Mete " + pendientes[0].frase + " en la caja");
          } else if (doble) {
            ehAcierto(capitalizar(objetivos[0].frase) + " y " + objetivos[1].frase + " están en la caja");
          } else {
            ehAcierto(capitalizar(it.frase) + " está en la caja");
          }
        },
      });
    });

    eh.ayuda = function () {
      if (pendientes.length) compRepetirAnimacion(els[pendientes[0].word], "pista");
    };
    ehStageEl.appendChild(fila);
    ehStageEl.appendChild(caja);
    ehOrden(doble
      ? "Mete " + objetivos[0].frase + " y luego " + objetivos[1].frase
      : "Mete " + objetivos[0].frase + " en la caja");
  }

  // ----- Juego 2: "¿Donde lo pongo?" -----
  // Un mueble (mesa, cama o caja) con zonas alrededor y un dibujo para mover.
  // Nivel 1: encima / dentro · Nivel 2: + debajo · Nivel 3: + al lado.
  var DONDE_RELS = [["encima", "dentro"], ["encima", "dentro", "debajo"], ["encima", "dentro", "debajo", "lado"]];
  var DONDE_TXT = { encima: "encima de", debajo: "debajo de", dentro: "dentro de", lado: "al lado de" };
  var DONDE_MUEBLES = {
    mesa: {
      frase: "la mesa",
      rels: ["encima", "debajo", "lado"],
      svg:
        '<svg class="eh-capa" viewBox="0 0 200 160" aria-hidden="true">' +
        '<rect x="22" y="80" width="13" height="78" rx="3" fill="#9A5B2A" stroke="#5E3414" stroke-width="3"/>' +
        '<rect x="165" y="80" width="13" height="78" rx="3" fill="#9A5B2A" stroke="#5E3414" stroke-width="3"/>' +
        '<rect x="8" y="66" width="184" height="16" rx="5" fill="#C27B3E" stroke="#5E3414" stroke-width="3"/>' +
        "</svg>",
      // Zonas en % del mueble: [left, top, width, height].
      zonas: { encima: [4, 0, 92, 41], debajo: [18, 52, 64, 48] },
    },
    cama: {
      frase: "la cama",
      rels: ["encima", "debajo", "lado"],
      svg:
        '<svg class="eh-capa" viewBox="0 0 200 160" aria-hidden="true">' +
        '<rect x="28" y="88" width="11" height="68" rx="3" fill="#7A4B22" stroke="#4A2A10" stroke-width="3"/>' +
        '<rect x="178" y="88" width="11" height="68" rx="3" fill="#7A4B22" stroke="#4A2A10" stroke-width="3"/>' +
        '<rect x="6" y="24" width="22" height="132" rx="6" fill="#A8692F" stroke="#4A2A10" stroke-width="3"/>' +
        '<rect x="22" y="78" width="172" height="14" rx="4" fill="#A8692F" stroke="#4A2A10" stroke-width="3"/>' +
        '<rect x="24" y="60" width="168" height="20" rx="8" fill="#FFFFFF" stroke="#4A2A10" stroke-width="3"/>' +
        '<ellipse cx="50" cy="56" rx="20" ry="9" fill="#FFFFFF" stroke="#4A2A10" stroke-width="3"/>' +
        '<rect x="80" y="56" width="114" height="28" rx="8" fill="#5FA8FF" stroke="#4A2A10" stroke-width="3"/>' +
        '<path d="M96 62 v18 M120 62 v18 M144 62 v18 M168 62 v18" stroke="#3A8FFF" stroke-width="3"/>' +
        "</svg>",
      zonas: { encima: [14, 0, 84, 34], debajo: [22, 59, 64, 41] },
    },
    caja: {
      frase: "la caja",
      rels: ["dentro", "lado"],
    },
  };
  var dondeAnterior = "";

  function dondeRonda(nivel) {
    var rels = DONDE_RELS[nivel];
    var opciones = [];
    Object.keys(DONDE_MUEBLES).forEach(function (m) {
      DONDE_MUEBLES[m].rels.forEach(function (r) {
        if (rels.indexOf(r) >= 0 && m + r !== dondeAnterior) opciones.push({ mueble: m, rel: r });
      });
    });
    // Primero se elige la relacion (todas igual de probables) y luego el mueble.
    var rel = shuffle(rels.filter(function (r) {
      return opciones.some(function (o) { return o.rel === r; });
    }))[0];
    var elegida = shuffle(opciones.filter(function (o) { return o.rel === rel; }))[0];
    dondeAnterior = elegida.mueble + elegida.rel;
    var mueble = DONDE_MUEBLES[elegida.mueble];
    var it = ehSacar("donde", state.content.escucha.donde, 1)[0];

    var escena = document.createElement("div");
    escena.className = "eh-escena";
    var zonas = [];
    function zona(r, cls) {
      var z = document.createElement("div");
      z.className = "eh-zona" + (cls ? " " + cls : "");
      z.setAttribute("data-rel", r);
      zonas.push(z);
      return z;
    }
    escena.appendChild(zona("lado", "eh-lado"));
    var cont = document.createElement("div");
    cont.className = "eh-mueble eh-mueble-" + elegida.mueble;
    if (elegida.mueble === "caja") {
      var caja = crearCaja();
      caja.classList.add("eh-zona");
      caja.setAttribute("data-rel", "dentro");
      zonas.push(caja);
      cont.appendChild(caja);
    } else {
      cont.innerHTML = mueble.svg;
      Object.keys(mueble.zonas).forEach(function (r) {
        var z = zona(r, "eh-zona-" + r);
        var p = mueble.zonas[r];
        z.style.left = p[0] + "%";
        z.style.top = p[1] + "%";
        z.style.width = p[2] + "%";
        z.style.height = p[3] + "%";
        cont.appendChild(z);
      });
    }
    escena.appendChild(cont);
    escena.appendChild(zona("lado", "eh-lado"));

    var salida = document.createElement("div");
    salida.className = "eh-salida";
    var el = ehDibujo(it);
    salida.appendChild(el);

    function zonaEn(x, y) {
      for (var i = 0; i < zonas.length; i++) if (puntoDentro(zonas[i], x, y)) return zonas[i];
      return null;
    }
    hacerArrastrable(el, {
      puede: function () { return !eh.bloqueado; },
      zonaEn: zonaEn,
      marcar: function (z) { zonas.forEach(function (x) { x.classList.toggle("encima", x === z); }); },
      tap: function () { compRepetirAnimacion(el, "toque"); },
      soltar: function (z) {
        if (!z) { volverASuSitio(el); return; }
        if (z.getAttribute("data-rel") !== elegida.rel) {
          volverASuSitio(el);
          compRepetirAnimacion(z, "mal");
          ehFallo();
          return;
        }
        el.classList.add("colocado");
        encogerHacia(el, z);
        var destino = z.querySelector(".eh-caja-dentro") || z;
        setTimeout(function () { ponerDentro(destino, it); }, 250);
        ehAcierto(capitalizar(it.frase) + " está " + DONDE_TXT[elegida.rel] + " " + mueble.frase);
      },
    });

    eh.ayuda = function () {
      zonas.forEach(function (z) {
        if (z.getAttribute("data-rel") === elegida.rel) compRepetirAnimacion(z, "pista");
      });
    };
    ehStageEl.appendChild(escena);
    ehStageEl.appendChild(salida);
    ehOrden("Pon " + it.frase + " " + DONDE_TXT[elegida.rel] + " " + mueble.frase);
  }

  // ----- Juego 3: "¿Cual es?" -----
  // Varios dibujos iguales que solo cambian de color o de tamaño:
  // "Mete la pelota roja", "Mete el coche grande". Dibujos propios en SVG para
  // controlar exactamente el color.
  // Nivel 1: 3 colores · Nivel 2: grande/pequeño · Nivel 3: 4 colores ·
  // Nivel 4: color + tamaño ("Mete la pelota roja pequeña").
  var CUAL_COLORES = [
    { m: "rojo", f: "roja", hex: "#E53935" },
    { m: "azul", f: "azul", hex: "#1E88E5" },
    { m: "amarillo", f: "amarilla", hex: "#FDD835" },
    { m: "verde", f: "verde", hex: "#43A047" },
  ];
  var CUAL_OBJETOS = [
    {
      id: "pelota", frase: "la pelota", fem: true,
      svg: function (c) {
        return '<svg viewBox="0 0 100 100" aria-hidden="true">' +
          '<circle cx="50" cy="50" r="44" fill="' + c + '" stroke="#2E2A26" stroke-width="4"/>' +
          '<path d="M9 44 Q50 66 91 44" fill="none" stroke="#FFFFFF" stroke-width="8" opacity="0.85"/>' +
          '<path d="M30 12 Q42 50 30 88" fill="none" stroke="#FFFFFF" stroke-width="6" opacity="0.6"/>' +
          '<ellipse cx="66" cy="26" rx="9" ry="6" fill="#FFFFFF" opacity="0.55"/>' +
          "</svg>";
      },
    },
    {
      id: "coche", frase: "el coche", fem: false,
      svg: function (c) {
        return '<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(0 8)">' +
          '<path d="M6 64 L6 50 Q8 41 19 39 L29 38 L39 22 Q42 18 48 18 L70 18 Q76 18 79 23 L89 38 Q96 40 96 49 L96 64 Z" fill="' + c + '" stroke="#2E2A26" stroke-width="4" stroke-linejoin="round"/>' +
          '<path d="M44 24 L37 37 L58 37 L58 24 Z M62 24 L62 37 L83 37 L76 24 Z" fill="#D6F0FF" stroke="#2E2A26" stroke-width="3" stroke-linejoin="round"/>' +
          '<circle cx="27" cy="65" r="11" fill="#2E2A26"/><circle cx="27" cy="65" r="4.5" fill="#C9C9C9"/>' +
          '<circle cx="76" cy="65" r="11" fill="#2E2A26"/><circle cx="76" cy="65" r="4.5" fill="#C9C9C9"/>' +
          "</g></svg>";
      },
    },
    {
      id: "globo", frase: "el globo", fem: false,
      svg: function (c) {
        return '<svg viewBox="0 0 100 100" aria-hidden="true">' +
          '<path d="M50 77 Q43 86 51 92 Q58 97 50 100" fill="none" stroke="#555" stroke-width="2.5"/>' +
          '<polygon points="45,79 55,79 50,71" fill="' + c + '" stroke="#2E2A26" stroke-width="3" stroke-linejoin="round"/>' +
          '<ellipse cx="50" cy="39" rx="30" ry="35" fill="' + c + '" stroke="#2E2A26" stroke-width="4"/>' +
          '<ellipse cx="38" cy="25" rx="7" ry="11" fill="#FFFFFF" opacity="0.5"/>' +
          "</svg>";
      },
    },
  ];

  function cualRonda(nivel) {
    var obj = ehSacar("cual", CUAL_OBJETOS, 1, function (o) { return o.id; })[0];
    var colores = shuffle(CUAL_COLORES);
    var items = [];
    var conColor = nivel !== 1, conTam = nivel === 1 || nivel === 3;
    if (nivel === 0) items = colores.slice(0, 3).map(function (c) { return { color: c }; });
    if (nivel === 1) items = [{ color: colores[0] }, { color: colores[0], pequeno: true }];
    if (nivel === 2) items = colores.map(function (c) { return { color: c }; });
    if (nivel === 3) {
      items = [colores[0], colores[1]].reduce(function (acc, c) {
        return acc.concat([{ color: c }, { color: c, pequeno: true }]);
      }, []);
    }
    items = shuffle(items);
    items.forEach(function (it, i) {
      it.word = "cual" + i;
      it.svg = obj.svg(it.color.hex);
      it.desc = obj.frase +
        (conColor ? " " + (obj.fem ? it.color.f : it.color.m) : "") +
        (conTam ? " " + (it.pequeno ? (obj.fem ? "pequeña" : "pequeño") : "grande") : "");
    });
    var objetivo = items[Math.floor(Math.random() * items.length)];
    ehRondaCaja(items, objetivo, "Mete " + objetivo.desc, capitalizar(objetivo.desc) + " está en la caja");
  }

  // Ronda tipica de "una fila de dibujos + caja" en la que solo vale "objetivo"
  // (¿Cuál es?, ¿Para qué sirve?).
  function ehRondaCaja(items, objetivo, orden, textoOk) {
    var els = [];
    var fila = document.createElement("div");
    fila.className = "eh-fila";
    fila.style.setProperty("--n", items.length);
    var caja = crearCaja();
    var dentro = caja.querySelector(".eh-caja-dentro");

    items.forEach(function (it) {
      var slot = document.createElement("div");
      slot.className = "eh-slot";
      var el = ehDibujo(it);
      els.push(el);
      slot.appendChild(el);
      fila.appendChild(slot);
      hacerArrastrable(el, {
        puede: function () { return !eh.bloqueado; },
        zonaEn: function (x, y) { return puntoDentro(caja, x, y) ? caja : null; },
        marcar: function (z) { caja.classList.toggle("encima", !!z); },
        tap: function () { compRepetirAnimacion(el, "toque"); },
        soltar: function (z) {
          if (!z) { volverASuSitio(el); return; }
          if (it !== objetivo) {
            volverASuSitio(el);
            compRepetirAnimacion(caja, "mal");
            ehFallo();
            return;
          }
          el.classList.add("colocado");
          encogerHacia(el, dentro);
          setTimeout(function () { ponerDentro(dentro, it); }, 250);
          compRepetirAnimacion(caja, "bien");
          ehAcierto(textoOk);
        },
      });
    });

    eh.ayuda = function () { compRepetirAnimacion(els[items.indexOf(objetivo)], "pista"); };
    ehStageEl.appendChild(fila);
    ehStageEl.appendChild(caja);
    ehOrden(orden);
  }

  // ----- Juego 4: "¿Para que sirve?" -----
  // La orden no nombra el objeto, dice para qué sirve: "Mete lo que sirve para
  // beber", "Mete lo que nos ponemos en los pies".
  // Nivel 1: 3 opciones de las más fáciles · Nivel 2: 4 de las fáciles · Nivel 3: 4 de todas.
  var SIRVE_N = [3, 4, 4];
  var sirveUltimo = "";
  function sirveRonda(nivel) {
    var todos = state.content.escucha.sirve;
    var pool = nivel < 2 ? todos.filter(function (x) { return x.facil; }) : todos;
    var clave = nivel < 2 ? "sirve-facil" : "sirve";
    var objetivo = ehSacar(clave, pool, 1)[0];
    // Al cambiar de nivel cambia el mazo: que no se repita la ultima orden.
    if (objetivo.word === sirveUltimo) objetivo = ehSacar(clave, pool, 1)[0];
    sirveUltimo = objetivo.word;
    var otros = shuffle(pool.filter(function (x) { return x.word !== objetivo.word; })).slice(0, SIRVE_N[nivel] - 1);
    var items = shuffle([objetivo].concat(otros));
    ehRondaCaja(items, objetivo, "Mete " + objetivo.orden, objetivo.ok);
  }

  // ----- Juego 5: "Parejas" -----
  // Arriba las cosas, abajo sus parejas (sin nombres). La voz nombra una cosa
  // ("Lleva el hueso a su pareja") y hay que llevarla a la que le corresponde;
  // al acertar se dice la relacion ("El perro come el hueso").
  // Nivel 1: 2 parejas · Nivel 2: 3 · Nivel 3: 4.
  var PAREJAS_N = [2, 3, 4];
  // Como mucho 2 parejas de "animal que come algo" por ronda: con mas, el hueso
  // podria ir tambien al gato, la zanahoria a la gallina...
  var PAREJAS_MAX_ANIMALES = 2;
  function parejasRonda(nivel) {
    var n = PAREJAS_N[nivel];
    var lista = state.content.escucha.parejas;
    var claveDe = function (x) { return x.cosa.word; };
    var animales = 0;
    var elegidas = ehSacar("parejas", lista, n, claveDe).filter(function (x) {
      return x.grupo !== "animal" || ++animales <= PAREJAS_MAX_ANIMALES;
    });
    shuffle(lista).forEach(function (x) {
      if (elegidas.length < n && x.grupo !== "animal" && elegidas.indexOf(x) < 0) elegidas.push(x);
    });
    var cola = shuffle(elegidas);
    var elsCosa = {};
    var dianas = [];

    var filaCosas = document.createElement("div");
    filaCosas.className = "eh-fila";
    filaCosas.style.setProperty("--n", n);
    var filaParejas = document.createElement("div");
    filaParejas.className = "eh-fila eh-fila-parejas";
    filaParejas.style.setProperty("--n", n);

    shuffle(elegidas).forEach(function (par) {
      var diana = document.createElement("div");
      diana.className = "eh-diana";
      diana.innerHTML = '<img src="assets/pictos/' + par.pareja.file + '" alt="">';
      diana.par = par;
      dianas.push(diana);
      filaParejas.appendChild(diana);
    });
    function dianaEn(x, y) {
      for (var i = 0; i < dianas.length; i++) {
        if (!dianas[i].classList.contains("hecha") && puntoDentro(dianas[i], x, y)) return dianas[i];
      }
      return null;
    }

    shuffle(elegidas).forEach(function (par) {
      var slot = document.createElement("div");
      slot.className = "eh-slot";
      var el = ehDibujo(par.cosa);
      elsCosa[claveDe(par)] = el;
      slot.appendChild(el);
      filaCosas.appendChild(slot);
      hacerArrastrable(el, {
        puede: function () { return !eh.bloqueado; },
        zonaEn: dianaEn,
        marcar: function (z) { dianas.forEach(function (d) { d.classList.toggle("encima", d === z); }); },
        tap: function () { compRepetirAnimacion(el, "toque"); },
        soltar: function (z) {
          if (!z) { volverASuSitio(el); return; }
          // Solo vale la cosa que ha dicho la voz, y en su pareja.
          if (par !== cola[0] || z.par !== par) {
            volverASuSitio(el);
            compRepetirAnimacion(z, "mal");
            ehFallo();
            return;
          }
          el.classList.add("colocado");
          encogerHacia(el, z);
          setTimeout(function () {
            z.classList.add("hecha");
            var mini = document.createElement("img");
            mini.className = "eh-diana-mini entra";
            mini.src = "assets/pictos/" + par.cosa.file;
            mini.alt = "";
            z.appendChild(mini);
          }, 250);
          compRepetirAnimacion(z, "bien");
          cola.shift();
          if (cola.length) ehPaso(par.rel, "Lleva " + cola[0].cosa.frase + " a su pareja");
          else ehAcierto(par.rel);
        },
      });
    });

    eh.ayuda = function () {
      if (cola.length) compRepetirAnimacion(elsCosa[claveDe(cola[0])], "pista");
    };
    ehStageEl.appendChild(filaCosas);
    ehStageEl.appendChild(filaParejas);
    ehOrden("Lleva " + cola[0].cosa.frase + " a su pareja");
  }

  // ----- Juego 6: "¿Quien lo hace?" -----
  // La voz pregunta "¿Quién bebe agua?" y hay que tocar (o arrastrar a la
  // pantalla) al personaje correcto. Los otros personajes de cada pregunta estan
  // elegidos a mano para que NO puedan hacer esa accion (el coche no bebe agua):
  // asi la respuesta se deduce entendiendo la pregunta, no recordando el video.
  // Al acertar se ve el video de "Frases simples" con la frase completa.
  // Nivel 1: 3 personajes · Nivel 2: 4.
  var QUIEN_N = [3, 4];
  function quienRonda(nivel) {
    var datos = state.content.escucha.quien;
    var porFrase = {};
    datos.personajes.forEach(function (x) { porFrase[x.frase] = x; });
    var pregunta = ehSacar("quien", datos.preguntas, 1, function (q) { return q.video; })[0];
    var otros = shuffle(pregunta.otros).slice(0, QUIEN_N[nivel] - 1).map(function (f) { return porFrase[f]; });
    var opciones = shuffle([pregunta.sujeto].concat(otros));
    var frase = capitalizar(pregunta.sujeto.frase) + " " + pregunta.accion;
    var els = [];

    var pantalla = document.createElement("div");
    pantalla.className = "eh-pantalla";
    pantalla.innerHTML = '<span class="eh-pantalla-icono" aria-hidden="true">❓</span>';

    var fila = document.createElement("div");
    fila.className = "eh-fila";
    fila.style.setProperty("--n", opciones.length);

    function elegir(el, it) {
      if (eh.bloqueado) return;
      if (it !== pregunta.sujeto) {
        volverASuSitio(el);
        compRepetirAnimacion(el, "mal");
        ehFallo();
        return;
      }
      el.classList.add("colocado");
      encogerHacia(el, pantalla);
      var video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.setAttribute("playsinline", "");
      video.setAttribute("muted", "");
      video.src = "assets/videos/" + pregunta.video;
      pantalla.innerHTML = "";
      pantalla.appendChild(video);
      pantalla.classList.add("con-video");
      video.play().catch(function () {});
      ehAcierto(frase);
    }

    opciones.forEach(function (it) {
      var slot = document.createElement("div");
      slot.className = "eh-slot";
      var el = ehDibujo(it);
      els.push(el);
      slot.appendChild(el);
      fila.appendChild(slot);
      hacerArrastrable(el, {
        puede: function () { return !eh.bloqueado; },
        zonaEn: function (x, y) { return puntoDentro(pantalla, x, y) ? pantalla : null; },
        marcar: function (z) { pantalla.classList.toggle("encima", !!z); },
        // Aqui tocar = elegir (tocar o arrastrar a la pantalla, lo que le salga).
        tap: function () { elegir(el, it); },
        soltar: function (z) {
          if (!z) { volverASuSitio(el); return; }
          elegir(el, it);
        },
      });
    });

    eh.ayuda = function () { compRepetirAnimacion(els[opciones.indexOf(pregunta.sujeto)], "pista"); };
    ehStageEl.appendChild(pantalla);
    ehStageEl.appendChild(fila);
    ehOrden("¿Quién " + pregunta.accion + "?");
  }

  // ----- Juego 7: "Encima y debajo" -----
  // Como el ejercicio de la logopeda con tarjetas: varios animales en fila y la
  // voz dice "Pon el mono encima del leon". Los dos son animales que se pueden
  // mover, asi que hay que entender CUAL se mueve y CUAL se queda (el error
  // tipico es el contrario: el leon encima del mono). Se arrastra un animal
  // sobre otro y se queda apilado.
  // Nivel 1: 2 animales, encima · Nivel 2: 3 animales, encima · Nivel 3: 3, encima o debajo.
  var APILA_N = [2, 3, 3];
  function deArticulo(frase) {
    return frase.indexOf("el ") === 0 ? "del " + frase.slice(3) : "de " + frase;
  }
  // Lleva el centro de "el" al punto (cx, cy) de la pantalla, con rebote.
  function llevarCentroA(el, cx, cy) {
    var r = el.getBoundingClientRect();
    var m = new DOMMatrix(getComputedStyle(el).transform);
    var dx = m.m41 + cx - (r.left + r.width / 2);
    var dy = m.m42 + cy - (r.top + r.height / 2);
    el.style.transition = "transform 0.45s cubic-bezier(0.3, 1.3, 0.5, 1)";
    el.style.transform = "translate(" + dx + "px," + dy + "px)";
  }
  function apilaRonda(nivel) {
    var animales = ehSacar("apila", state.content.escucha.apila, APILA_N[nivel]);
    var par = shuffle(animales).slice(0, 2);
    var mover = par[0], fijo = par[1];
    var rel = nivel === 2 && Math.random() < 0.5 ? "debajo" : "encima";
    // Como queda al final: quien arriba y quien abajo.
    var arriba = rel === "encima" ? mover : fijo;
    var abajo = rel === "encima" ? fijo : mover;
    var els = [], slots = [];

    var fila = document.createElement("div");
    fila.className = "eh-fila eh-fila-apila";
    fila.style.setProperty("--n", animales.length);
    animales.forEach(function (it) {
      var slot = document.createElement("div");
      slot.className = "eh-slot";
      var el = ehDibujo(it);
      slot.appendChild(el);
      fila.appendChild(slot);
      els.push(el);
      slots.push(slot);
    });
    function elDe(it) { return els[animales.indexOf(it)]; }

    els.forEach(function (el, i) {
      var it = animales[i];
      hacerArrastrable(el, {
        puede: function () { return !eh.bloqueado; },
        // Vale soltarlo en cualquier parte de la columna del otro animal
        // (el animal o el hueco de encima).
        zonaEn: function (x, y) {
          for (var j = 0; j < slots.length; j++) {
            if (j !== i && puntoDentro(slots[j], x, y)) return slots[j];
          }
          return null;
        },
        marcar: function (z) { slots.forEach(function (s) { s.classList.toggle("encima", s === z); }); },
        tap: function () { compRepetirAnimacion(el, "toque"); },
        soltar: function (z) {
          if (!z) { volverASuSitio(el); return; }
          var otro = animales[slots.indexOf(z)];
          // Vale llevar el animal que dice la voz al otro. En "debajo" tambien
          // vale lo equivalente (poner el otro encima): queda igual.
          var bien = (it === mover && otro === fijo) ||
            (rel === "debajo" && it === fijo && otro === mover);
          if (!bien) {
            volverASuSitio(el);
            compRepetirAnimacion(elDe(otro), "mal");
            ehFallo();
            return;
          }
          var elArriba = elDe(arriba), elAbajo = elDe(abajo);
          var subir = 0.86;
          if (el === elArriba) {
            // Lo ha puesto encima: se queda justo sobre el otro.
            var rb = elAbajo.getBoundingClientRect();
            llevarCentroA(elArriba, rb.left + rb.width / 2, rb.top + rb.height / 2 - rb.height * subir);
          } else {
            // Ha llevado el de abajo: el otro sube y este ocupa su sitio.
            var ra = elArriba.getBoundingClientRect();
            llevarCentroA(elArriba, ra.left + ra.width / 2, ra.top + ra.height / 2 - ra.height * subir);
            llevarCentroA(elAbajo, ra.left + ra.width / 2, ra.top + ra.height / 2);
          }
          elArriba.style.zIndex = "3";
          elAbajo.style.zIndex = "2";
          elArriba.classList.add("colocado");
          elAbajo.classList.add("colocado");
          ehAcierto(capitalizar(mover.frase) + " está " + rel + " " + deArticulo(fijo.frase));
        },
      });
    });

    // Pista: se mueve el animal que hay que llevar (lo que mas le cuesta).
    eh.ayuda = function () { compRepetirAnimacion(elDe(mover), "pista"); };
    ehStageEl.appendChild(fila);
    ehOrden("Pon " + mover.frase + " " + rel + " " + deArticulo(fijo.frase));
  }

  buildEscuchaMenu();
  screens.escucha.addEventListener("touchstart", ehActividad, { passive: true, capture: true });
  screens.escucha.addEventListener("mousedown", ehActividad, true);
  ehRepetirEl.addEventListener("click", function () {
    if (!eh.orden || eh.bloqueado) return;
    compRepetirAnimacion(ehRepetirEl, "pulsa");
    eh.repeticiones = 0;
    ehDecir(eh.orden);
  });

  // ---------- CONCEPTOS ----------
  var conceptosContentEl = document.getElementById("conceptos-content");
  var conceptoDotsEl = document.getElementById("concepto-dots");

  function renderConcepto() {
    var pares = state.content.conceptos;
    var par = pares[state.conceptoIndex];
    conceptosContentEl.innerHTML = "";
    par.items.forEach(function (it, i) {
      var card = document.createElement("div");
      card.className = "concepto-card";
      card.innerHTML =
        '<img src="assets/pictos/' + it.file + '" alt="' + it.word + '">' +
        "<span>" + it.word + "</span>";
      card.addEventListener("click", function () {
        speak(it.word);
      });
      conceptosContentEl.appendChild(card);
      if (i === 0) {
        var vs = document.createElement("span");
        vs.className = "concepto-vs";
        vs.textContent = "🆚";
        conceptosContentEl.appendChild(vs);
      }
    });
    conceptoDotsEl.innerHTML = "";
    pares.forEach(function (_, i) {
      var dot = document.createElement("span");
      dot.className = "dot" + (i === state.conceptoIndex ? " active" : "");
      conceptoDotsEl.appendChild(dot);
    });
    speak(par.items[0].word + ". " + par.items[1].word + ".");
  }

  function buildConceptosScreen() {
    state.conceptoIndex = 0;
    renderConcepto();
  }

  document.getElementById("concepto-prev").addEventListener("click", function () {
    var n = state.content.conceptos.length;
    state.conceptoIndex = (state.conceptoIndex - 1 + n) % n;
    renderConcepto();
  });
  document.getElementById("concepto-next").addEventListener("click", function () {
    var n = state.content.conceptos.length;
    state.conceptoIndex = (state.conceptoIndex + 1) % n;
    renderConcepto();
  });

  // ---------- VOCABULARIO: LETRAS ----------
  var LETRAS = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZ".split("");
  var letrasGridEl = document.getElementById("letras-grid");
  var letrasTitleEl = document.getElementById("letras-title");

  // ---------- ESTADISTICAS DE VOCABULARIO (para el Área para papás) ----------
  var VOCAB_STATS_KEY = "loganpedia_vocab_stats";

  function loadVocabStats() {
    var stats = {};
    LETRAS.forEach(function (l) { stats[l] = 0; });
    try {
      var raw = localStorage.getItem(VOCAB_STATS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        LETRAS.forEach(function (l) {
          if (typeof parsed[l] === "number") stats[l] = parsed[l];
        });
      }
    } catch (e) {}
    return stats;
  }

  function registrarVisitaLetra(letra) {
    try {
      var stats = loadVocabStats();
      stats[letra] = (stats[letra] || 0) + 1;
      localStorage.setItem(VOCAB_STATS_KEY, JSON.stringify(stats));
    } catch (e) {}
  }

  function buildLetrasGrid() {
    if (!state.content) return;
    letrasTitleEl.textContent =
      state.nivel === "facil" ? "Fácil · elige una letra" : "Difícil · elige una letra";
    letrasGridEl.innerHTML = "";
    LETRAS.forEach(function (letra) {
      var entry = state.content.letters[letra];
      var words = entry ? entry[state.nivel] : [];
      var btn = document.createElement("button");
      btn.className = "letra-btn";
      btn.textContent = letra;
      if (!words || words.length === 0) {
        btn.disabled = true;
      } else {
        btn.addEventListener("click", function () {
          state.letra = letra;
          state.palabraIndex = 0;
          registrarVisitaLetra(letra);
          renderPalabra();
          goTo("vocab-palabra");
        });
      }
      letrasGridEl.appendChild(btn);
    });
  }

  // ---------- VOCABULARIO: PALABRA ----------
  var palabraLetraTitleEl = document.getElementById("palabra-letra-title");
  var palabraPictoEl = document.getElementById("palabra-picto");
  var palabraTextEl = document.getElementById("palabra-text");
  var palabraDotsEl = document.getElementById("palabra-dots");

  function currentWords() {
    return state.content.letters[state.letra][state.nivel];
  }

  function renderPalabra() {
    window.speechSynthesis.cancel();
    var words = currentWords();
    var w = words[state.palabraIndex];
    palabraLetraTitleEl.textContent = "Letra " + state.letra;
    palabraPictoEl.src = "assets/pictos/" + w.file;
    palabraPictoEl.alt = w.word;
    palabraTextEl.textContent = w.word;
    palabraDotsEl.innerHTML = "";
    words.forEach(function (_, i) {
      var dot = document.createElement("span");
      dot.className = "dot" + (i === state.palabraIndex ? " active" : "");
      palabraDotsEl.appendChild(dot);
    });
  }

  document.getElementById("palabra-prev").addEventListener("click", function () {
    var n = currentWords().length;
    state.palabraIndex = (state.palabraIndex - 1 + n) % n;
    renderPalabra();
  });
  document.getElementById("palabra-next").addEventListener("click", function () {
    var n = currentWords().length;
    state.palabraIndex = (state.palabraIndex + 1) % n;
    renderPalabra();
  });
  document.getElementById("palabra-picto").addEventListener("click", function () {
    speak(currentWords()[state.palabraIndex].word);
  });

  // ---------- AREA PARA PAPAS ----------
  var papasResumenEl = document.getElementById("papas-resumen");
  var papasRankingEl = document.getElementById("papas-ranking");
  var papasSinExplorarEl = document.getElementById("papas-sin-explorar");

  var papasJuegosEl = document.getElementById("papas-juegos");

  function renderPapasJuegos() {
    var stats = cargarStatsJuegos();
    papasJuegosEl.innerHTML = "";
    var juegos = [{ id: "comprension", titulo: "Comprensión", emoji: "🗂️" }].concat(EH_JUEGOS);
    var filas = juegos.filter(function (j) { return stats[j.id]; });
    if (!filas.length) {
      var vacio = document.createElement("p");
      vacio.className = "papas-vacio";
      vacio.textContent = "Todavía no ha jugado a ningún juego.";
      papasJuegosEl.appendChild(vacio);
      return;
    }
    filas.forEach(function (j) {
      var s = stats[j.id];
      var total = s.aciertos + s.fallos;
      var pct = total ? Math.round((s.aciertos / total) * 100) : 0;
      var row = document.createElement("div");
      row.className = "papas-row papas-row-juego";
      row.innerHTML =
        '<span class="papas-row-pos">' + j.emoji + "</span>" +
        '<span class="papas-row-juego-nombre">' + j.titulo + "</span>" +
        '<span class="papas-row-veces">✔ ' + s.aciertos + " · ✖ " + s.fallos + " · " + pct + "%</span>";
      papasJuegosEl.appendChild(row);
    });
  }

  var papasOcultarEl = document.getElementById("papas-ocultar-nombres");
  papasOcultarEl.addEventListener("change", function () {
    try { localStorage.setItem(OCULTAR_NOMBRES_KEY, papasOcultarEl.checked ? "1" : "0"); } catch (e) {}
    aplicarOcultarNombres();
  });

  function renderPapas() {
    papasOcultarEl.checked = ocultarNombres();
    renderPapasJuegos();
    var stats = loadVocabStats();
    var vistas = LETRAS.filter(function (l) { return stats[l] > 0; });
    var sinVer = LETRAS.filter(function (l) { return !stats[l]; });

    papasResumenEl.textContent = vistas.length + " de " + LETRAS.length + " letras exploradas";

    papasRankingEl.innerHTML = "";
    if (vistas.length === 0) {
      var vacio = document.createElement("p");
      vacio.className = "papas-vacio";
      vacio.textContent = "Logan todavía no ha explorado ninguna letra.";
      papasRankingEl.appendChild(vacio);
    } else {
      vistas
        .slice()
        .sort(function (a, b) { return stats[b] - stats[a]; })
        .forEach(function (l, i) {
          var row = document.createElement("div");
          row.className = "papas-row";
          row.innerHTML =
            '<span class="papas-row-pos">' + (i + 1) + "</span>" +
            '<span class="papas-row-letra">' + l + "</span>" +
            '<span class="papas-row-veces">' + stats[l] + (stats[l] === 1 ? " vez" : " veces") + "</span>";
          papasRankingEl.appendChild(row);
        });
    }

    papasSinExplorarEl.innerHTML = "";
    if (sinVer.length === 0) {
      var todas = document.createElement("p");
      todas.className = "papas-vacio";
      todas.textContent = "¡Logan ha explorado todas las letras!";
      papasSinExplorarEl.appendChild(todas);
    } else {
      sinVer.forEach(function (l) {
        var chip = document.createElement("span");
        chip.className = "papas-chip";
        chip.textContent = l;
        papasSinExplorarEl.appendChild(chip);
      });
    }
  }

  // ---------- SERVICE WORKER ----------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
