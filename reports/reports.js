// ============================================================
// VISIT GUBBIO — /reports: inviti alle strutture (solo admin)
// I dati stanno nella tabella inviti_strutture: il database li mostra
// e li fa modificare SOLO agli admin. Le email partono dalla funzione
// "gestione-attivita" (azione "invita"), che ricontrolla che chi la
// chiama sia admin.
// ============================================================

(function () {
  var SUPABASE_URL = "https://kcoglivbakjyxszoruka.supabase.co";
  var SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtjb2dsaXZiYWtqeXhzem9ydWthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwNDA0NTcsImV4cCI6MjA4ODYxNjQ1N30.ICFTE2V6Y62BjT2gagazjLvyW8RZIZUji_D575hC5sY";
  var PER_CHIAMATA = 25; // stesso valore di INVITI_PER_CHIAMATA nella funzione
  var LIMITE_GIORNO = 60; // stesso valore di LIMITE_INVITI_GIORNO nella funzione

  var TIPI = {
    agriturismo: { label: "Agriturismo", color: "#6f9a24" },
    hotel: { label: "Hotel", color: "#00838f" },
    bnb: { label: "B&B", color: "#00695c" },
    affittacamere: { label: "Affittacamere", color: "#8d6e63" },
    casa_vacanze: { label: "Casa vacanze", color: "#3f51b5" },
    campeggio: { label: "Campeggio", color: "#2e7d32" },
    altro: { label: "Altro", color: "#78716c" }
  };

  // Stati mostrati (quelli "in attesa" dipendono dai giorni passati)
  var STATI = {
    da_inviare: { label: "Da inviare", cls: "s-todo" },
    in_corso: { label: "Inviata · in corso", cls: "s-sent" },
    attesa7: { label: "Nessuna risposta · 7 gg", cls: "s-wait7" },
    attesa15: { label: "Nessuna risposta · 15 gg", cls: "s-wait15" },
    risposto: { label: "Ha risposto", cls: "s-ok" },
    non_contattare: { label: "Non contattare", cls: "s-stop" }
  };

  var db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  });

  var rows = [];
  var selected = new Set();
  var filterStato = null;
  var filterTipo = null;
  var sending = false;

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

  function days(iso) {
    return iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : 0;
  }

  function statoDi(r) {
    if (r.stato !== "inviata") return r.stato;
    var d = days(r.ultima_inviata_at);
    return d >= 15 ? "attesa15" : d >= 7 ? "attesa7" : "in_corso";
  }

  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return String(d.getDate()).padStart(2, "0") + "/" +
      String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
  }

  function tipoNorm(t) {
    var v = String(t || "").toLowerCase().trim();
    if (/agri/.test(v)) return "agriturismo";
    if (/b\s*&\s*b|bed|breakfast|^bnb$/.test(v)) return "bnb";
    if (/hotel|albergo|resid/.test(v)) return "hotel";
    if (/affitta/.test(v)) return "affittacamere";
    if (/casa|vacanz|appart/.test(v)) return "casa_vacanze";
    if (/camp/.test(v)) return "campeggio";
    return TIPI[v] ? v : "altro";
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ------------------------------------------------------------ accesso
  async function showApp(user) {
    // Solo gli admin: il ruolo si legge dalla tabella utenti.
    var res = await db.from("utenti").select("ruolo").eq("id", user.id).maybeSingle();
    if (!res.data || res.data.ruolo !== "admin") {
      await db.auth.signOut();
      showLogin("Il tuo account non è un amministratore: questa pagina è riservata agli admin di Visit Gubbio.");
      return;
    }
    $("who").textContent = user.email;
    $("login-view").hidden = true;
    $("app-view").hidden = false;
    loadStats();
    // Sezioni "Contenuti nell'app" e "Contatti Instagram" (contatti.js)
    document.dispatchEvent(new CustomEvent("vg:admin", { detail: { db: db, toast: toast } }));
    await load();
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
      if (i % 2 === (giorni.length - 1) % 2) {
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
    fig.appendChild(el("p", "as-csum", "Totale nei 14 giorni: " + nf.format(somma)));
  }

  function showLogin(error) {
    $("app-view").hidden = true;
    $("login-view").hidden = false;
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
    rows = [];
    showLogin();
  });

  // ------------------------------------------------------------ dati
  async function load() {
    var res = await db.from("inviti_strutture").select("*").order("nome");
    if (res.error) {
      toast("Errore nel caricare l'elenco: " + res.error.message, true);
      return;
    }
    rows = res.data || [];
    render();
  }

  async function update(r, values) {
    var res = await db.from("inviti_strutture").update(values).eq("id", r.id);
    if (res.error) { toast("Errore: " + res.error.message, true); return; }
    Object.assign(r, values);
    render();
  }

  async function remove(r) {
    if (!confirm('Eliminare "' + r.nome + '" dall\'elenco?')) return;
    var res = await db.from("inviti_strutture").delete().eq("id", r.id);
    if (res.error) { toast("Errore: " + res.error.message, true); return; }
    rows = rows.filter(function (x) { return x.id !== r.id; });
    selected.delete(r.id);
    render();
  }

  // ------------------------------------------------------------ invio
  // ---------- anteprima email (stesso testo che parte davvero) ----------
  // strutture con lo stesso indirizzo email (ricevono un'unica email)
  function stessaEmail(r) {
    return rows.filter(function (x) {
      return x.email.toLowerCase() === r.email.toLowerCase() && (x.stato === "da_inviare" || x.stato === "inviata");
    }).sort(function (a, b) { return a.nome.localeCompare(b.nome, "it"); });
  }

  // un id per indirizzo email: la funzione aggiunge da sola le altre strutture
  function unaPerEmail(list) {
    var visti = new Set();
    return list.filter(function (r) {
      var k = r.email.toLowerCase();
      if (visti.has(k)) return false;
      visti.add(k);
      return true;
    }).map(function (r) { return r.id; });
  }

  function nomiGruppo(r) {
    var g = stessaEmail(r);
    if (g.length < 2) return '"' + r.nome + '"';
    return '"' + g.map(function (x) { return x.nome; }).join('", "') + '" (stessa email, un\'unica email)';
  }

  async function preview(r) {
    var gruppo = r ? stessaEmail(r) : [];
    if (r && !gruppo.length) gruppo = [r];
    var promemoria = gruppo.some(function (x) { return x.invii > 0; });
    $("pv-from").textContent = "Visit Gubbio <info@visitgubbio.eu>";
    $("pv-to").textContent = r ? r.email : "(email della struttura)";
    $("pv-subject").textContent = "…";
    $("pv-frame").srcdoc = "<p style='font-family:sans-serif;color:#736c64;padding:24px'>Caricamento…</p>";
    $("preview").hidden = false;
    try {
      var res = await db.functions.invoke("gestione-attivita", {
        body: { azione: "anteprima_invito", nomi: gruppo.map(function (x) { return x.nome; }), promemoria: promemoria },
      });
      if (res.error) throw res.error;
      $("pv-subject").textContent = res.data.subject;
      $("pv-frame").srcdoc = '<meta charset="utf-8"><body style="margin:0">' + res.data.html + "</body>";
    } catch (e) {
      $("preview").hidden = true;
      toast("Anteprima non disponibile: " + (e.message || e), true);
    }
  }
  $("pv-close").addEventListener("click", function () { $("preview").hidden = true; });
  $("preview").addEventListener("click", function (e) { if (e.target === $("preview")) $("preview").hidden = true; });
  $("preview-btn").addEventListener("click", function () {
    var first = rows.filter(function (r) { return r.stato === "da_inviare"; })[0] || rows[0];
    preview(first || null);
  });

  // ---------- conteggi del giorno (ora italiana) ----------
  var giornoRoma = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome" });
  function oggi(iso) { return !!iso && giornoRoma.format(new Date(iso)) === giornoRoma.format(new Date()); }

  // email (indirizzi) già invitate oggi
  function inviateOggi() {
    var s = new Set();
    rows.forEach(function (r) { if (oggi(r.ultima_inviata_at)) s.add(r.email.toLowerCase()); });
    return s.size;
  }
  function restanoOggi() { return Math.max(0, LIMITE_GIORNO - inviateOggi()); }

  // indirizzi bloccati: una delle loro strutture ha risposto o ha detto NO
  function bloccate() {
    var s = new Set();
    rows.forEach(function (r) {
      if (r.stato === "risposto" || r.stato === "non_contattare") s.add(r.email.toLowerCase());
    });
    return s;
  }
  // un id per ogni indirizzo ancora da invitare, in ordine alfabetico
  function daInvitare() {
    var b = bloccate();
    return unaPerEmail(rows.filter(function (r) {
      return r.stato === "da_inviare" && !b.has(r.email.toLowerCase());
    }));
  }

  function msgLimite() {
    return "Per oggi hai già inviato " + LIMITE_GIORNO + " inviti, il massimo giornaliero " +
      "(serve a non finire nello spam). Domani potrai inviare i prossimi " + LIMITE_GIORNO + ".";
  }

  async function send(ids, label) {
    if (sending || !ids.length) return;
    var restano = restanoOggi();
    if (restano === 0) { alert(msgLimite()); return; }
    var avviso = "";
    if (ids.length > restano) {
      avviso = "\n\nOggi ne puoi inviare ancora " + restano + " (massimo " + LIMITE_GIORNO +
        " al giorno): partono le prime " + restano + ", le altre " + (ids.length - restano) + " domani.";
      ids = ids.slice(0, restano);
    }
    label += avviso;
    if (sending || !ids.length) return;
    if (!confirm(label + "\n\nPartono ora " + ids.length + " email da info@visitgubbio.eu " +
      "(chi ha più strutture riceve un'unica email con tutte).")) return;
    sending = true;
    $("send-all-btn").disabled = true;
    $("send-selected-btn").disabled = true;
    $("progress").hidden = false;
    var done = 0;
    var stopped = "";
    for (var i = 0; i < ids.length; i += PER_CHIAMATA) {
      var chunk = ids.slice(i, i + PER_CHIAMATA);
      setProgress(done, ids.length);
      try {
        var res = await db.functions.invoke("gestione-attivita", {
          body: { azione: "invita", ids: chunk }
        });
        var data = res.data || {};
        if (res.error) {
          var msg = res.error.message;
          try { msg = (await res.error.context.json()).error || msg; } catch (e) {}
          stopped = msg;
          break;
        }
        done += data.inviate || 0;
        if (data.limite_raggiunto) {
          stopped = msgLimite();
          break;
        }
      } catch (e) {
        stopped = String(e && e.message || e);
        break;
      }
      // piccola pausa tra un gruppo e l'altro
      await new Promise(function (r) { setTimeout(r, 1200); });
    }
    setProgress(done, ids.length);
    sending = false;
    selected.clear();
    await load();
    var fine = "Inviate " + done + " email. Le trovi in \"Inviata · in corso\" con la data di invio.";
    if (!stopped && restanoOggi() === 0) stopped = msgLimite();
    $("progress-text").textContent = fine + (stopped ? " " + stopped : "");
    if (stopped && !/Per oggi/.test(stopped)) toast(stopped, true);
    else toast(fine);
  }

  function setProgress(done, total) {
    $("progress-bar").style.width = (total ? Math.round(done * 100 / total) : 0) + "%";
    $("progress-text").textContent = "Invio in corso… " + done + " / " + total;
  }

  $("send-all-btn").addEventListener("click", function () {
    var ids = daInvitare();
    var n = Math.min(ids.length, restanoOggi());
    send(ids, "Inviare l'invito alle prossime " + n + " strutture \"Da inviare\" (in ordine alfabetico)?");
  });

  $("send-selected-btn").addEventListener("click", function () {
    var ids = unaPerEmail(rows.filter(function (r) {
      return selected.has(r.id) && (r.stato === "da_inviare" || r.stato === "inviata");
    }));
    if (!ids.length) {
      toast("Tra i selezionati non c'è nessuno a cui inviare (chi ha risposto o non vuole essere contattato viene saltato).", true);
      return;
    }
    send(ids, "Inviare (o rimandare) l'invito alle strutture selezionate?\nA chi l'ha già ricevuto arriva come \"Promemoria\".");
  });

  // ------------------------------------------------------------ filtri
  function visible() {
    var q = $("search").value.trim().toLowerCase();
    return rows.filter(function (r) {
      if (filterStato && statoDi(r) !== filterStato) return false;
      if (filterTipo && tipoNorm(r.tipo) !== filterTipo) return false;
      if (q && (r.nome + " " + r.email).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  $("search").addEventListener("input", render);
  $("select-all").addEventListener("change", function () {
    visible().forEach(function (r) {
      if ($("select-all").checked) selected.add(r.id); else selected.delete(r.id);
    });
    render();
  });

  // ------------------------------------------------------------ disegno
  function render() {
    renderStats();
    renderTypeChips();
    var list = visible();
    var ul = $("list");
    ul.textContent = "";
    list.forEach(function (r) { ul.appendChild(card(r)); });
    $("empty").hidden = list.length > 0;
    $("count-label").textContent = list.length + " in elenco · " + selected.size + " selezionati";
    $("select-all").checked = list.length > 0 && list.every(function (r) { return selected.has(r.id); });
    renderSendInfo();
    $("send-selected-btn").disabled = sending || !selected.size;
    $("send-selected-btn").textContent = "Invia / rimanda ai selezionati (" + selected.size + ")";
  }

  function renderSendInfo() {
    var todo = daInvitare().length;            // indirizzi ancora da invitare
    var fatte = inviateOggi();
    var restano = restanoOggi();
    var ora = Math.min(todo, restano);
    var btn = $("send-all-btn");
    if (!todo) btn.textContent = "Nessun invito da inviare";
    else if (!restano) btn.textContent = "Per oggi hai finito (" + LIMITE_GIORNO + "/" + LIMITE_GIORNO + ")";
    else btn.textContent = "Invia i prossimi " + ora + " (max " + LIMITE_GIORNO + " al giorno)";
    btn.disabled = sending || !todo || !restano;

    var giorni = todo ? Math.ceil(Math.max(0, todo - restano) / LIMITE_GIORNO) + (restano ? 1 : 0) : 0;
    if (!restano && todo) giorni = Math.ceil(todo / LIMITE_GIORNO);
    var box = $("send-info");
    box.textContent = "";
    function riga(html) { var p = el("p"); p.innerHTML = html; box.appendChild(p); }
    riga("<strong>Oggi:</strong> " + fatte + " / " + LIMITE_GIORNO + " inviti inviati" +
      (restano ? " · ne puoi inviare ancora <strong>" + restano + "</strong>" : " · <strong>limite raggiunto, riprova domani</strong>"));
    riga("<strong>Da invitare:</strong> " + todo + " email" +
      (todo ? " · al ritmo di " + LIMITE_GIORNO + " al giorno finisci in circa <strong>" + giorni +
        (giorni === 1 ? " giorno" : " giorni") + "</strong>" : " · hai invitato tutti 🎉"));
  }

  function renderStats() {
    var box = $("stats");
    box.textContent = "";
    var counts = { tutti: rows.length };
    Object.keys(STATI).forEach(function (k) { counts[k] = 0; });
    rows.forEach(function (r) { counts[statoDi(r)]++; });
    document.dispatchEvent(new CustomEvent("vg:summary", { detail: { key: "email", items: [
      [rows.length, "Strutture", "s-all"], [counts.da_inviare, "Da inviare", "s-todo"],
      [counts.in_corso + counts.attesa7 + counts.attesa15, "In attesa di risposta", "s-sent"],
      [counts.risposto, "Hanno risposto", "s-ok"]] } }));
    [["tutti", "Totale", "s-all"]].concat(Object.keys(STATI).map(function (k) {
      return [k, STATI[k].label, STATI[k].cls];
    })).forEach(function (s) {
      var b = el("button", "stat " + s[2] + ((filterStato === s[0] || (!filterStato && s[0] === "tutti")) ? " active" : ""));
      b.type = "button";
      b.appendChild(el("strong", null, String(counts[s[0]])));
      b.appendChild(el("span", null, s[1]));
      b.addEventListener("click", function () {
        filterStato = s[0] === "tutti" || filterStato === s[0] ? null : s[0];
        render();
      });
      box.appendChild(b);
    });
  }

  function renderTypeChips() {
    var box = $("type-chips");
    box.textContent = "";
    var present = {};
    rows.forEach(function (r) { present[tipoNorm(r.tipo)] = (present[tipoNorm(r.tipo)] || 0) + 1; });
    Object.keys(TIPI).filter(function (k) { return present[k]; }).forEach(function (k) {
      var c = el("button", "chip" + (filterTipo === k ? " active" : ""), TIPI[k].label + " · " + present[k]);
      c.type = "button";
      c.style.setProperty("--c", TIPI[k].color);
      c.addEventListener("click", function () {
        filterTipo = filterTipo === k ? null : k;
        render();
      });
      box.appendChild(c);
    });
  }

  function card(r) {
    var tipo = TIPI[tipoNorm(r.tipo)];
    var stato = STATI[statoDi(r)];
    var li = el("li", "card");
    li.style.setProperty("--c", tipo.color);

    var top = el("div", "card-top");
    var cb = el("input");
    cb.type = "checkbox";
    cb.checked = selected.has(r.id);
    cb.setAttribute("aria-label", "Seleziona " + r.nome);
    cb.addEventListener("change", function () {
      if (cb.checked) selected.add(r.id); else selected.delete(r.id);
      render();
    });
    top.appendChild(cb);
    var title = el("div", "card-title");
    title.appendChild(el("h3", null, r.nome));
    var tags = el("div", "tags");
    tags.appendChild(el("span", "type-tag", tipo.label));
    tags.appendChild(el("span", "state-tag " + stato.cls, stato.label));
    title.appendChild(tags);
    top.appendChild(title);
    li.appendChild(top);

    var info = el("p", "card-info");
    var a = el("a", null, r.email);
    a.href = "mailto:" + r.email;
    info.appendChild(a);
    if (r.telefono) info.appendChild(document.createTextNode(" · " + r.telefono));
    li.appendChild(info);

    var altre = rows.filter(function (x) {
      return x.id !== r.id && x.email.toLowerCase() === r.email.toLowerCase();
    }).map(function (x) { return x.nome; });
    if (altre.length) {
      li.appendChild(el("p", "card-meta same-mail",
        "Stessa email di: " + altre.join(", ") + " · ricevono un'unica email insieme"));
    }

    if (r.ultima_inviata_at) {
      li.appendChild(el("p", "card-meta",
        "Ultimo invio " + fmtDate(r.ultima_inviata_at) + " (" + (days(r.ultima_inviata_at) === 0 ? "oggi" : days(r.ultima_inviata_at) + " gg fa") + ") · " +
        r.invii + (r.invii === 1 ? " invio" : " invii") +
        (r.risposto_at ? " · risposto il " + fmtDate(r.risposto_at) : "")));
    }

    var actions = el("div", "actions");
    function action(label, cls, fn) {
      var b = el("button", "btn small " + (cls || ""), label);
      b.type = "button";
      b.addEventListener("click", fn);
      actions.appendChild(b);
    }
    if (r.stato === "da_inviare") {
      action("Invia", "primary", function () { send([r.id], "Inviare l'invito a " + nomiGruppo(r) + "?"); });
    }
    if (r.stato === "inviata") {
      action("Rimanda", "primary", function () { send([r.id], "Rimandare l'invito a " + nomiGruppo(r) + '? Arriva come "Promemoria".'); });
    }
    if (r.stato !== "risposto") {
      action("Ha risposto", "ok", function () { update(r, { stato: "risposto", risposto_at: new Date().toISOString() }); });
    }
    if (r.stato !== "non_contattare") {
      action("Non contattare", "stop", function () {
        if (confirm('"' + r.nome + '" non riceverà più email da questa pagina. Confermi?')) {
          update(r, { stato: "non_contattare" });
        }
      });
    }
    if (r.stato === "risposto" || r.stato === "non_contattare") {
      action("Ripristina", "", function () {
        update(r, { stato: r.invii > 0 ? "inviata" : "da_inviare", risposto_at: null });
      });
    }
    action("Vedi email", "", function () { preview(r); });
    action("Elimina", "ghost", function () { remove(r); });
    li.appendChild(actions);
    return li;
  }

  // ------------------------------------------------------------ aggiunta
  Object.keys(TIPI).forEach(function (k) {
    var o = el("option", null, TIPI[k].label);
    o.value = k;
    $("add-tipo").appendChild(o);
  });

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  $("add-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var email = $("add-email").value.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { toast("Email non valida", true); return; }
    var res = await db.from("inviti_strutture").insert({
      nome: $("add-nome").value.trim(),
      tipo: $("add-tipo").value,
      email: email,
      telefono: $("add-telefono").value.trim() || null,
      fonte: "manuale"
    }).select().single();
    if (res.error) {
      toast(res.error.code === "23505" ? "Questa struttura è già nell'elenco" : "Errore: " + res.error.message, true);
      return;
    }
    rows.push(res.data);
    rows.sort(function (a, b) { return a.nome.localeCompare(b.nome, "it"); });
    $("add-form").reset();
    render();
    toast("Aggiunta: " + res.data.nome);
  });

  $("import-btn").addEventListener("click", async function () {
    var lines = $("import-text").value.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    // stessa email ammessa per strutture diverse: si salta solo email + nome già presenti
    var key = function (email, nome) { return email.toLowerCase() + "|" + String(nome).toLowerCase(); };
    var known = new Set(rows.map(function (r) { return key(r.email, r.nome); }));
    var nuove = [];
    var scartate = 0;
    lines.forEach(function (line) {
      var f = line.split(line.indexOf("\t") !== -1 ? "\t" : ";").map(function (x) {
        return x.trim().replace(/^"|"$/g, "");
      });
      var email = (f[2] || "").toLowerCase();
      if (!EMAIL_RE.test(email) || !f[0]) { scartate++; return; } // anche l'intestazione
      if (known.has(key(email, f[0]))) { scartate++; return; }
      known.add(key(email, f[0]));
      nuove.push({
        nome: f[0], tipo: tipoNorm(f[1]), email: email,
        telefono: f[3] || null, indirizzo: f[4] || null, sito: f[5] || null,
        fonte: "importazione"
      });
    });
    if (!nuove.length) {
      $("import-result").textContent = "Nessuna struttura nuova da importare (" + scartate + " righe saltate).";
      return;
    }
    var res = await db.from("inviti_strutture").insert(nuove);
    if (res.error) { toast("Errore: " + res.error.message, true); return; }
    $("import-result").textContent = "Importate " + nuove.length + " strutture" +
      (scartate ? " (" + scartate + " righe saltate: intestazione, email mancanti o già presenti)." : ".");
    $("import-text").value = "";
    await load();
  });

  // ------------------------------------------------------------ avvio
  db.auth.getSession().then(function (res) {
    var user = res.data.session && res.data.session.user;
    if (user) showApp(user); else showLogin();
  });
})();
