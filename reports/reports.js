// ============================================================
// VISIT GUBBIO — /reports: accesso (solo admin) e statistiche app.
// Le altre sezioni (contatti.js, iscritti.js) partono con l'evento
// "vg:admin" quando l'accesso è verificato.
// ============================================================

(function () {
  var SUPABASE_URL = "https://kcoglivbakjyxszoruka.supabase.co";
  var SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtjb2dsaXZiYWtqeXhzem9ydWthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwNDA0NTcsImV4cCI6MjA4ODYxNjQ1N30.ICFTE2V6Y62BjT2gagazjLvyW8RZIZUji_D575hC5sY";
  var db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  });

  var $ = function (id) { return document.getElementById(id); };

  // ------------------------------------------------------------ utilità
  function toast(text, isError) {
    var t = $("toast");
    t.textContent = text;
    t.className = "toast" + (isError ? " error" : "");
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.hidden = true; }, 4200);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ------------------------------------------------------------ verifica in due passaggi
  // Tre casi:
  //  - codice già attivato: va scritto a ogni nuovo accesso;
  //  - non attivato e database che non lo pretende ancora: si propone, con "Più tardi";
  //  - non attivato e database che lo pretende: va attivato per entrare.
  var fattore = null;          // id del fattore da verificare
  var codiceRimandato = false; // "Più tardi", vale fino alla ricarica della pagina

  /** True se si può entrare; altrimenti mostra il modulo giusto e torna false. */
  async function codiceInserito() {
    var aal = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal.data && aal.data.currentLevel === "aal2") return true;
    // Il server (non la sessione salvata) dice quali codici sono attivi.
    var lista = await db.auth.mfa.listFactors();
    if (lista.error) {
      showLogin("Non riesco a controllare la verifica in due passaggi. Riprova ad accedere.");
      return false;
    }
    var attivi = lista.data.totp.filter(function (f) { return f.status === "verified"; });
    if (attivi.length) {
      fattore = attivi[0].id;
      mostraCodice(false, false);
      return false;
    }
    // Attivazioni lasciate a metà: si tolgono, altrimenti la nuova non parte.
    for (var f of lista.data.all) {
      if (f.status !== "verified") await db.auth.mfa.unenroll({ factorId: f.id });
    }
    var giaAdmin = await db.rpc("is_admin");
    var nuovo = await db.auth.mfa.enroll({
      factorType: "totp", issuer: "Visit Gubbio", friendlyName: "Area riservata"
    });
    if (nuovo.error) {
      if (giaAdmin.data === true) return true; // non ancora obbligatorio: non si blocca nessuno
      showLogin("Non riesco ad attivare la verifica in due passaggi. Riprova tra poco.");
      return false;
    }
    fattore = nuovo.data.id;
    var qr = nuovo.data.totp.qr_code;
    $("mfa-qr").src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr.slice(qr.indexOf("<")));
    $("mfa-secret").textContent = nuovo.data.totp.secret;
    mostraCodice(true, giaAdmin.data === true);
    return false;
  }

  function mostraCodice(attivazione, rimandabile) {
    $("app-view").hidden = true;
    $("login-view").hidden = false;
    $("login-form").hidden = true;
    $("mfa-form").hidden = false;
    $("mfa-title").textContent = attivazione
      ? "Attiva la verifica in due passaggi"
      : "Scrivi il codice dell'app di autenticazione";
    $("mfa-setup").hidden = !attivazione;
    $("mfa-later").hidden = !rimandabile;
    $("mfa-lost").hidden = attivazione;
    $("mfa-error").hidden = true;
    $("mfa-code").value = "";
    $("mfa-code").focus();
  }

  /** Toglie dalla pagina il modulo del codice, con QR e chiave. */
  function chiudiCodice() {
    $("mfa-form").hidden = true;
    $("mfa-qr").removeAttribute("src");
    $("mfa-secret").textContent = "";
    $("mfa-code").value = "";
    fattore = null;
  }

  async function utenteCollegato() {
    var res = await db.auth.getSession();
    return res.data.session && res.data.session.user;
  }

  $("mfa-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var codice = $("mfa-code").value.replace(/\s/g, "");
    var errore = $("mfa-error");
    errore.hidden = true;
    $("mfa-btn").disabled = true;
    var res = await db.auth.mfa.challengeAndVerify({ factorId: fattore, code: codice });
    $("mfa-btn").disabled = false;
    if (res.error) {
      errore.textContent = res.error.status
        ? "Codice non corretto: scrivi quello che vedi adesso nell'app."
        : "Errore di connessione. Riprova.";
      errore.hidden = false;
      $("mfa-code").select();
      return;
    }
    chiudiCodice();
    var user = await utenteCollegato();
    if (user) showApp(user); else showLogin();
  });

  $("mfa-later").addEventListener("click", async function () {
    codiceRimandato = true;
    chiudiCodice();
    var user = await utenteCollegato();
    if (user) showApp(user); else showLogin();
  });

  $("mfa-cancel").addEventListener("click", async function () {
    await db.auth.signOut();
    showLogin();
  });

  // ------------------------------------------------------------ accesso
  async function showApp(user) {
    // Solo gli admin: il ruolo si legge dalla tabella utenti.
    var res = await db.from("utenti").select("ruolo").eq("id", user.id).maybeSingle();
    if (!res.data || res.data.ruolo !== "admin") {
      await db.auth.signOut();
      showLogin("Il tuo account non è un amministratore: questa pagina è riservata agli admin di Visit Gubbio.");
      return;
    }
    // Verifica in due passaggi: prima il codice, poi i dati.
    if (!codiceRimandato && !(await codiceInserito())) return;
    $("who").textContent = user.email;
    $("login-view").hidden = true;
    $("app-view").hidden = false;
    loadStats();
    loadVisite();
    // Sezioni "Contenuti nell'app", "Contatti" (contatti.js) e "Iscrizioni" (iscritti.js)
    document.dispatchEvent(new CustomEvent("vg:admin", { detail: { db: db, toast: toast } }));
  }

  // ============================================================ statistiche app
  var COL_IOS = "#257de0";      // categoriale 1
  var COL_ANDROID = "#f47230";  // categoriale 2
  var COL_UTENTI = "#b13b2e";   // serie unica (rosso Visit Gubbio)
  var nf = new Intl.NumberFormat("it-IT");
  var loadingStats = false;

  async function loadStats() {
    if (loadingStats) return;
    loadingStats = true;
    $("as-refresh").disabled = true;
    $("as-updated").textContent = "Caricamento…";
    try {
      var res = await db.functions.invoke("gestione-attivita", { body: { azione: "statistiche" } });
      if (res.error) {
        var msg = res.error.message;
        try { msg = (await res.error.context.json()).error || msg; } catch (e) {}
        throw new Error(msg);
      }
      renderAppStats(res.data);
    } catch (e) {
      $("as-updated").textContent = "Statistiche non disponibili: " + (e.message || e);
    } finally {
      loadingStats = false;
      $("as-refresh").disabled = false;
    }
  }
  $("as-refresh").addEventListener("click", loadStats);

  function tile(cls, label, value, sub, color) {
    var t = el("div", "as-tile " + (cls || ""));
    var h = el("div", "as-label");
    if (color) { var dot = el("span", "as-dot"); dot.style.background = color; h.appendChild(dot); }
    h.appendChild(document.createTextNode(label));
    t.appendChild(h);
    t.appendChild(el("div", "as-value", value));
    if (sub) t.appendChild(el("div", "as-sub", sub));
    return t;
  }

  function storeTile(label, s, color) {
    if (!s.collegato) return tile("off", label, "—", "Da collegare: vedi le istruzioni qui sotto", color);
    if (s.errore) return tile("off", label, "—", "Errore: " + s.errore, color);
    return tile("", label, nf.format(s.totale), "+" + nf.format(s.ultimi7) + " negli ultimi 7 giorni", color);
  }

  function renderAppStats(d) {
    var box = $("as-tiles");
    box.textContent = "";
    var ios = d.ios || {}, and = d.android || {}, ut = d.utenti || {};
    var okIos = ios.collegato && !ios.errore, okAnd = and.collegato && !and.errore;
    box.appendChild(storeTile("Download iPhone", ios, COL_IOS));
    box.appendChild(storeTile("Download Android", and, COL_ANDROID));
    if (okIos || okAnd) {
      var parz = okIos && okAnd ? "" : (okIos ? " (solo iPhone)" : " (solo Android)");
      box.appendChild(tile("total", "Totale download" + parz,
        nf.format((okIos ? ios.totale : 0) + (okAnd ? and.totale : 0)),
        "+" + nf.format((okIos ? ios.ultimi7 : 0) + (okAnd ? and.ultimi7 : 0)) + " negli ultimi 7 giorni"));
    } else {
      box.appendChild(tile("total off", "Totale download", "—", "Si calcola quando colleghi gli store"));
    }
    if (ut.errore) box.appendChild(tile("off", "Utenti registrati", "—", "Errore: " + ut.errore));
    else box.appendChild(tile("users", "Utenti registrati", nf.format(ut.totale),
      "+" + nf.format(ut.oggi) + " oggi · +" + nf.format(ut.ultimi7) + " in 7 gg · +" + nf.format(ut.ultimi30) + " in 30 gg"));

    if (okAnd && and.arresti) {
      var ar = and.arresti;
      box.appendChild(tile(ar.ultimi7 ? "warn" : "", "Arresti anomali Android", nf.format(ar.ultimi7),
        "negli ultimi 7 giorni · " + nf.format(ar.ultimi30) + " in 30 gg · " + nf.format(ar.anr7) +
        " blocchi (ANR) in 7 gg"));
    }
    $("as-setup").hidden = !!(ios.collegato && and.collegato);
    $("as-updated").textContent = "Aggiornato alle " +
      new Date(d.aggiornato).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

    // grafico download (iPhone + Android impilati)
    var serie = [];
    if (okIos) serie.push({ label: "iPhone", color: COL_IOS, giorni: ios.giorni });
    if (okAnd) serie.push({ label: "Android", color: COL_ANDROID, giorni: and.giorni });
    if (serie.length) barChart($("chart-downloads"), "Download al giorno · ultimi 14 giorni", serie);
    else emptyChart($("chart-downloads"), "Download al giorno", "Il grafico compare quando colleghi App Store e Google Play.");
    if (ut.giorni) barChart($("chart-users"), "Nuovi utenti registrati · ultimi 14 giorni",
      [{ label: "Utenti", color: COL_UTENTI, giorni: ut.giorni }]);
  }

  // ============================================================ visite sito
  var COL_VISITE = "#257de0";
  var NOMI_PAGINE = { home: "Home", sponsor: "Sostenitori", "chi-siamo": "Chi siamo", privacy: "Privacy", termini: "Termini" };
  var nomiLingue = null;
  try { nomiLingue = new Intl.DisplayNames(["it"], { type: "language" }); } catch (e) {}
  function nomeLingua(c) {
    if (c === "?") return "Non indicata";
    try { var n = nomiLingue && nomiLingue.of(c); if (n) return n.charAt(0).toUpperCase() + n.slice(1); } catch (e) {}
    return c.toUpperCase();
  }

  async function loadVisite() {
    $("vs-refresh").disabled = true;
    $("vs-updated").textContent = "Caricamento…";
    try {
      var res = await db.rpc("visite_sito_riepilogo");
      if (res.error) throw new Error(res.error.message);
      renderVisite(res.data);
    } catch (e) {
      $("vs-updated").textContent = "Visite non disponibili: " + (e.message || e);
    } finally {
      $("vs-refresh").disabled = false;
    }
  }
  $("vs-refresh").addEventListener("click", loadVisite);

  function listaBarre(fig, title, righe, nome) {
    fig.textContent = "";
    fig.appendChild(el("figcaption", "as-ctitle", title));
    if (!righe.length) { fig.appendChild(el("p", "as-empty", "Ancora nessuna visita.")); return; }
    var tot = righe.reduce(function (a, r) { return a + r.n; }, 0);
    var max = righe[0].n;
    var ul = el("ul", "vs-list");
    righe.forEach(function (r) {
      var li = el("li", "vs-row");
      li.appendChild(el("span", "vs-name", nome(r.nome)));
      var bar = el("span", "vs-bar"); var fill = el("span", "vs-fill");
      fill.style.width = Math.max(2, Math.round(r.n / max * 100)) + "%";
      bar.appendChild(fill); li.appendChild(bar);
      li.appendChild(el("span", "vs-num", nf.format(r.n) + " · " + Math.round(r.n / tot * 100) + "%"));
      ul.appendChild(li);
    });
    fig.appendChild(ul);
  }

  function renderVisite(d) {
    var box = $("vs-tiles");
    box.textContent = "";
    box.appendChild(tile("", "Oggi", nf.format(d.oggi)));
    box.appendChild(tile("", "Ultimi 7 giorni", nf.format(d.ultimi7)));
    box.appendChild(tile("", "Ultimi 30 giorni", nf.format(d.ultimi30)));
    box.appendChild(tile("total", "Totale", nf.format(d.totale),
      d.dal ? "dal " + new Date(d.dal + "T12:00:00").toLocaleDateString("it-IT") : "il conteggio è appena partito"));
    barChart($("chart-visite"), "Pagine viste al giorno · ultimi 30 giorni",
      [{ label: "Visite", color: COL_VISITE, giorni: d.giorni || [] }]);
    listaBarre($("vs-pagine"), "Pagine più viste · ultimi 30 giorni", d.pagine || [], function (n) { return NOMI_PAGINE[n] || n; });
    listaBarre($("vs-lingue"), "Lingua del browser · ultimi 30 giorni", d.lingue || [], nomeLingua);
    $("vs-updated").textContent = "Aggiornato alle " +
      new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  }

  function emptyChart(fig, title, text) {
    fig.textContent = "";
    fig.appendChild(el("figcaption", "as-ctitle", title));
    fig.appendChild(el("p", "as-empty", text));
  }

  var SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function ddmm(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }

  // Barre (impilate se più serie), con tooltip al passaggio
  function barChart(fig, title, serie) {
    fig.textContent = "";
    fig.appendChild(el("figcaption", "as-ctitle", title));
    if (serie.length > 1) {
      var leg = el("div", "as-legend");
      serie.forEach(function (s) {
        var it = el("span", "as-litem");
        var sw = el("span", "as-dot"); sw.style.background = s.color;
        it.appendChild(sw); it.appendChild(document.createTextNode(s.label));
        leg.appendChild(it);
      });
      fig.appendChild(leg);
    }
    var giorni = serie[0].giorni.map(function (g) { return g.data; });
    var tot = giorni.map(function (_, i) {
      return serie.reduce(function (a, s) { return a + (s.giorni[i] ? s.giorni[i].n : 0); }, 0);
    });
    var max = Math.max(1, Math.max.apply(null, tot));
    var nice = max <= 4 ? max : Math.ceil(max / 5) * 5;
    var W = 560, H = 190, L = 28, R = 6, T = 8, B = 24;
    var pw = W - L - R, ph = H - T - B, step = pw / giorni.length, bw = Math.max(6, step * 0.62);
    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": title, class: "as-svg" });
    [0, nice / 2, nice].forEach(function (v) {
      var y = T + ph - (v / nice) * ph;
      svg.appendChild(svgEl("line", { x1: L, x2: W - R, y1: y, y2: y, class: v ? "as-grid" : "as-base" }));
      var tx = svgEl("text", { x: L - 6, y: y + 4, class: "as-axis", "text-anchor": "end" });
      tx.textContent = Number.isInteger(v) ? v : "";
      svg.appendChild(tx);
    });
    var tip = el("div", "as-tip"); tip.hidden = true;
    giorni.forEach(function (d, i) {
      var x = L + i * step + (step - bw) / 2;
      var yBase = T + ph;
      var vivi = serie.map(function (s) { return { s: s, n: s.giorni[i] ? s.giorni[i].n : 0 }; })
        .filter(function (p) { return p.n > 0; });
      vivi.forEach(function (p, k) {
        var h = (p.n / nice) * ph;
        var top = k === vivi.length - 1;
        var gap = k > 0 ? 2 : 0;                   // spazio di 2px tra i segmenti
        var y = yBase - h, hh = Math.max(1, h - gap);
        var r = top ? Math.min(4, bw / 2, hh) : 0; // estremità arrotondata solo in cima
        var path = "M" + x + "," + (y + hh) + " V" + (y + r) +
          (r ? " Q" + x + "," + y + " " + (x + r) + "," + y : "") +
          " H" + (x + bw - r) +
          (r ? " Q" + (x + bw) + "," + y + " " + (x + bw) + "," + (y + r) : "") +
          " V" + (y + hh) + " Z";
        svg.appendChild(svgEl("path", { d: path, fill: p.s.color }));
        yBase = y;
      });
      var ogni = giorni.length > 16 ? 5 : 2;      // etichette: una ogni 2 giorni (o 5 se sono tanti)
      if (i % ogni === (giorni.length - 1) % ogni) {
        var lx = svgEl("text", { x: L + i * step + step / 2, y: H - 6, class: "as-axis", "text-anchor": "middle" });
        lx.textContent = ddmm(d);
        svg.appendChild(lx);
      }
      // area di passaggio più grande della barra
      var hit = svgEl("rect", { x: L + i * step, y: T, width: step, height: ph, fill: "transparent", class: "as-hit" });
      hit.addEventListener("mouseenter", function () {
        tip.textContent = "";
        tip.appendChild(el("strong", null, new Date(d + "T12:00:00").toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" })));
        serie.forEach(function (s) {
          var row = el("div", "as-trow");
          var sw = el("span", "as-dot"); sw.style.background = s.color;
          row.appendChild(sw);
          row.appendChild(document.createTextNode(s.label + ": " + nf.format(s.giorni[i] ? s.giorni[i].n : 0)));
          tip.appendChild(row);
        });
        if (serie.length > 1) tip.appendChild(el("div", "as-trow", "Totale: " + nf.format(tot[i])));
        tip.hidden = false;
        var pct = (L + i * step + step / 2) / W * 100;
        tip.style.left = pct + "%";
        tip.classList.toggle("right", pct > 70);
        hit.setAttribute("class", "as-hit on");
      });
      hit.addEventListener("mouseleave", function () { tip.hidden = true; hit.setAttribute("class", "as-hit"); });
      svg.appendChild(hit);
    });
    var wrap = el("div", "as-plot");
    wrap.appendChild(svg);
    wrap.appendChild(tip);
    fig.appendChild(wrap);
    var somma = tot.reduce(function (a, b) { return a + b; }, 0);
    fig.appendChild(el("p", "as-csum", "Totale nei " + giorni.length + " giorni: " + nf.format(somma)));
  }

  function showLogin(error) {
    $("app-view").hidden = true;
    $("login-view").hidden = false;
    $("login-form").hidden = false;
    chiudiCodice();
    codiceRimandato = false;
    $("login-error").hidden = !error;
    $("login-error").textContent = error || "";
  }

  $("login-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    $("login-btn").disabled = true;
    var res = await db.auth.signInWithPassword({
      email: $("login-email").value.trim(),
      password: $("login-password").value
    });
    $("login-btn").disabled = false;
    if (res.error) {
      showLogin("Email o password non corrette.");
      return;
    }
    $("login-password").value = "";
    showApp(res.data.user);
  });

  $("logout-btn").addEventListener("click", async function () {
    await db.auth.signOut();
    showLogin();
  });

  // ------------------------------------------------------------ avvio
  db.auth.getSession().then(function (res) {
    var user = res.data.session && res.data.session.user;
    if (user) showApp(user); else showLogin();
  });
})();
