// ============================================================
// VISIT GUBBIO — /reports: "Contenuti nell'app" e "Contatti con le attività"
// Parte quando reports.js ha verificato che l'utente è admin
// (evento "vg:admin" con il client Supabase già autenticato).
// I contatti stanno nella tabella contatti_instagram (solo admin).
// ============================================================

(function () {
  var db = null;
  var toast = function () {};
  var $ = function (id) { return document.getElementById(id); };
  var nf = new Intl.NumberFormat("it-IT");

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fmtDate(iso, withTime) {
    if (!iso) return "";
    var d = new Date(iso);
    var s = String(d.getDate()).padStart(2, "0") + "/" +
      String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
    if (withTime) s += " ore " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return s;
  }

  // ============================================================ contenuti
  // Gruppi come nel menu dell'app.
  var GRUPPI = [
    { titolo: "Mangiare e bere", voci: [
      { label: "Ristoranti", tab: "ristoranti" },
      { label: "Bar", tab: "bar" },
      { label: "Street food", luogo: "streetfood" }
    ] },
    { titolo: "Dormire", voci: [
      { label: "Hotel", tab: "hotel" },
      { label: "B&B", luogo: "bnb" },
      { label: "Agriturismi", luogo: "agriturismo" }
    ] },
    { titolo: "Da visitare e fare", voci: [
      { label: "Chiese", luogo: "chiesa" },
      { label: "Musei", luogo: "museo" },
      { label: "Botteghe", luogo: "negozio" },
      { label: "Sport", luogo: "sport" },
      { label: "Itinerari", tab: "itinerari" }
    ] },
    { titolo: "Servizi", voci: [
      { label: "Parcheggi", luogo: "parcheggio" },
      { label: "Ascensori", luogo: "ascensore" },
      { label: "Bagni pubblici", luogo: "bagno" }
    ] },
    { titolo: "Altri contenuti", voci: [
      { label: "Eventi", tab: "eventi", tipo: "evento" },
      { label: "Notizie", tab: "eventi", tipo: "notizia" },
      { label: "Pagine di storia", tab: "storia_contenuti" },
      { label: "Recensioni degli utenti", tab: "recensioni" }
    ] }
  ];
  var ATTIVITA = ["Ristoranti", "Bar", "Street food", "Hotel", "B&B", "Agriturismi", "Botteghe", "Sport"];
  var loadingContenuti = false;

  async function conta(tab, tipo) {
    var q = db.from(tab).select("id", { count: "exact", head: true });
    if (tipo) q = q.eq("tipo", tipo);
    var res = await q;
    if (res.error) throw res.error;
    return res.count || 0;
  }

  async function loadContenuti() {
    if (loadingContenuti) return;
    loadingContenuti = true;
    $("ct-refresh").disabled = true;
    try {
      var luoghi = {};
      var resL = await db.from("luoghi").select("tipo");
      if (resL.error) throw resL.error;
      (resL.data || []).forEach(function (r) { luoghi[r.tipo] = (luoghi[r.tipo] || 0) + 1; });

      var jobs = [];
      GRUPPI.forEach(function (g) {
        g.voci.forEach(function (v) {
          if (v.luogo) { v.n = luoghi[v.luogo] || 0; return; }
          jobs.push(conta(v.tab, v.tipo).then(function (n) { v.n = n; }, function () { v.n = null; }));
        });
      });
      await Promise.all(jobs);
      renderContenuti();
    } catch (e) {
      $("ct-groups").replaceChildren(el("p", "form-error", "Impossibile leggere i contenuti: " + (e.message || e)));
    } finally {
      loadingContenuti = false;
      $("ct-refresh").disabled = false;
    }
  }

  function renderContenuti() {
    var box = $("ct-groups");
    box.replaceChildren();
    var attivita = 0;
    GRUPPI.forEach(function (g) {
      var sec = el("div", "ct-group");
      sec.append(el("h3", "ct-group-title", g.titolo));
      var grid = el("div", "ct-grid");
      g.voci.forEach(function (v) {
        if (ATTIVITA.indexOf(v.label) >= 0 && v.n) attivita += v.n;
        var t = el("div", "ct-tile");
        t.append(el("strong", null, v.n == null ? "—" : nf.format(v.n)), el("span", null, v.label));
        grid.append(t);
      });
      sec.append(grid);
      box.append(sec);
    });
    $("ct-total").textContent = "Attività inserite (mangiare, bere, dormire, botteghe, sport): " + nf.format(attivita);
  }

  // ============================================================ contatti con le attività
  // Una sola lista divisa per categoria: chi abbiamo contattato (e come),
  // appuntamento, privacy firmata. Tabella contatti_instagram (solo admin).
  var CAT = {
    ristorante: { label: "Ristoranti", one: "Ristorante", color: "#b13b2e", gruppo: "Mangiare e bere" },
    bar: { label: "Bar", one: "Bar", color: "#00838f", gruppo: "Mangiare e bere" },
    streetfood: { label: "Street food", one: "Street food", color: "#e08a00", gruppo: "Mangiare e bere" },
    agriturismo: { label: "Agriturismi", one: "Agriturismo", color: "#6f9a24", gruppo: "Dormire" },
    hotel: { label: "Hotel", one: "Hotel", color: "#1e6fd9", gruppo: "Dormire" },
    bnb: { label: "B&B", one: "B&B", color: "#00695c", gruppo: "Dormire" },
    affittacamere: { label: "Affittacamere", one: "Affittacamere", color: "#8d6e63", gruppo: "Dormire" },
    casa_vacanze: { label: "Case vacanze", one: "Casa vacanze", color: "#3f51b5", gruppo: "Dormire" },
    campeggio: { label: "Campeggi", one: "Campeggio", color: "#2e7d32", gruppo: "Dormire" },
    negozio: { label: "Botteghe", one: "Bottega", color: "#ad1457", gruppo: "Altro" },
    sport: { label: "Sport", one: "Sport", color: "#5e35b1", gruppo: "Altro" },
    altro: { label: "Altro", one: "Altro", color: "#78716c", gruppo: "Altro" }
  };
  var CANALI = {
    instagram: "Instagram", email: "Email", telefono: "Telefono", whatsapp: "WhatsApp", persona: "Di persona"
  };
  var FASI = [
    { key: "da_contattare", label: "Da contattare", cls: "s-todo" },
    { key: "messaggio", label: "Contattati", cls: "s-sent" },
    { key: "appuntamento", label: "Appuntamento preso", cls: "s-wait7" },
    { key: "contratto", label: "Privacy firmata", cls: "s-ok" }
  ];
  var FASE_TAG = { da_contattare: "Da contattare", messaggio: "Contattato", appuntamento: "Appuntamento", contratto: "Privacy firmata" };
  var contatti = [];
  var filtroCat = null;   // null = tutte le categorie
  var mostraApp = false;  // mostra anche le attività che sono già nell'app
  var nomiApp = [];       // nomi (normalizzati) delle attività già nell'app
  var filtroFase = null;

  function faseDi(r) {
    if (r.contratto_at) return "contratto";
    if (r.appuntamento_at) return "appuntamento";
    if (r.messaggio_at) return "messaggio";
    return "da_contattare";
  }
  function faseIdx(r) { return FASI.findIndex(function (x) { return x.key === faseDi(r); }); }
  // "Contattati" conta anche chi poi è andato avanti; "Da contattare" solo chi manca
  function inFase(r, key) {
    var i = faseIdx(r), j = FASI.findIndex(function (x) { return x.key === key; });
    return key === "da_contattare" ? i === 0 : i >= j;
  }

  // Nome "pulito" per il confronto con l'app: minuscolo, senza accenti,
  // punteggiatura e parole generiche (ristorante, pizzeria, bar...).
  var GENERICHE = /\b(ristorante|pizzeria|trattoria|osteria|taverna|locanda|bar|caffe|cafe|pub|hotel|albergo|agriturismo|b ?& ?b|bnb|bed and breakfast|affittacamere|casa vacanze|da|dal|dai|il|lo|la|le|i|gli|l|del|della|dei|di)\b/g;
  function base(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[’'`]/g, " ").replace(/[^a-z0-9& ]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function norm(s) { return base(s).replace(GENERICHE, " ").replace(/\s+/g, " ").trim(); }
  // Stessa categoria: nome pulito uguale o contenuto (almeno 6 lettere).
  // Categoria diversa: solo nome identico (così "Bar Emma" non diventa "Da Emma").
  function trovaInApp(nome, cat) {
    var n = norm(nome), b = base(nome);
    if (!n) return null;
    for (var i = 0; i < nomiApp.length; i++) {
      var a = nomiApp[i];
      if (a.b === b) return a.nome;
      if (a.cat !== cat) continue;
      if (a.n === n) return a.nome;
      var corto = a.n.length < n.length ? a.n : n, lungo = corto === n ? a.n : n;
      if (corto.length >= 6 && (" " + lungo + " ").indexOf(" " + corto + " ") >= 0) return a.nome;
    }
    return null;
  }
  async function loadNomiApp() {
    var tabs = [
      ["ristorante", db.from("ristoranti").select("nome")], ["bar", db.from("bar").select("nome")],
      ["hotel", db.from("hotel").select("nome")],
      [null, db.from("luoghi").select("nome,tipo").in("tipo", ["streetfood", "bnb", "agriturismo", "negozio", "sport"])]
    ];
    var res = await Promise.all(tabs.map(function (t) { return t[1]; }));
    var out = [];
    res.forEach(function (r, i) {
      (r.data || []).forEach(function (x) {
        var n = norm(x.nome);
        if (n) out.push({ n: n, b: base(x.nome), nome: x.nome, cat: tabs[i][0] || x.tipo });
      });
    });
    nomiApp = out;
  }
  function segnaInApp() {
    contatti.forEach(function (r) { r._inApp = trovaInApp(r.nome, r.categoria); });
  }

  function handle(v) {
    var h = String(v || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?].*$/, "").replace(/^@/, "");
    return h || null;
  }

  async function loadContatti() {
    var res = await db.from("contatti_instagram").select("*").order("nome");
    if (res.error) {
      var msg = /contatti_instagram|canale|column/.test(res.error.message || "")
        ? "Manca l'aggiornamento della tabella contatti: esegui supabase_contatti_attivita.sql su Supabase."
        : "Impossibile leggere i contatti: " + res.error.message;
      $("ig-list").replaceChildren(el("li", "form-error", msg));
      return;
    }
    contatti = res.data || [];
    try { await loadNomiApp(); } catch (e) { nomiApp = []; }
    segnaInApp();
    if (filtroCat && !contatti.some(function (r) { return r.categoria === filtroCat; })) filtroCat = null;
    renderContatti();
  }

  async function salva(r, values) {
    var res = await db.from("contatti_instagram").update(values).eq("id", r.id);
    if (res.error) {
      toast(/canale/.test(res.error.message) ? "Esegui supabase_contatti_attivita.sql su Supabase" : "Errore: " + res.error.message, true);
      return false;
    }
    Object.assign(r, values);
    renderContatti();
    return true;
  }

  function conteggi(rows) {
    var c = { tot: rows.length, messaggio: 0, appuntamento: 0, contratto: 0, da_contattare: 0 };
    rows.forEach(function (r) {
      var i = faseIdx(r);
      if (i === 0) c.da_contattare++;
      if (i >= 1) c.messaggio++;
      if (i >= 2) c.appuntamento++;
      if (i >= 3) c.contratto++;
    });
    return c;
  }

  function catCard(key, label, color, rows) {
    var c = conteggi(rows);
    var b = el("button", "cc-cat" + (filtroCat === key ? " active" : ""));
    b.type = "button";
    b.style.setProperty("--c", color);
    var head = el("div", "cc-cat-head");
    head.append(el("span", "cc-cat-name", label), el("strong", null, String(c.tot)));
    var bar = el("div", "cc-bar");
    var pct = function (n) { return c.tot ? (100 * n / c.tot) + "%" : "0%"; };
    var s1 = el("span", "cc-bar-sent"); s1.style.width = pct(c.messaggio);
    var s2 = el("span", "cc-bar-appt"); s2.style.width = pct(c.appuntamento);
    var s3 = el("span", "cc-bar-ok"); s3.style.width = pct(c.contratto);
    bar.append(s1, s2, s3);
    var meta = el("div", "cc-cat-meta");
    meta.append(
      el("span", null, c.messaggio + " contattati"),
      el("span", null, c.appuntamento + " app."),
      el("span", null, c.contratto + " firmati")
    );
    var left = el("div", "cc-left" + (c.da_contattare ? "" : " zero"), c.da_contattare ? c.da_contattare + " da contattare" : "Tutti contattati");
    b.append(head, bar, meta, left);
    b.addEventListener("click", function () { filtroCat = key; filtroFase = null; renderContatti(); });
    return b;
  }

  function renderContatti() {
    var nApp = contatti.filter(function (r) { return r._inApp; }).length;
    var vis = mostraApp ? contatti : contatti.filter(function (r) { return !r._inApp; });
    var chk = $("ig-inapp");
    chk.parentNode.hidden = !nApp;
    $("ig-inapp-n").textContent = String(nApp);
    var tot = conteggi(vis);
    document.dispatchEvent(new CustomEvent("vg:summary", { detail: { key: "contatti", items: [
      [tot.tot, "Attività in lista", "s-all"], [tot.messaggio, "Contattate", "s-sent"],
      [tot.appuntamento, "Appuntamenti", "s-wait7"], [tot.contratto, "Privacy firmate", "s-ok"]] } }));

    // Categorie, raggruppate come nell'app
    var box = $("ig-cats");
    box.replaceChildren();
    var tutte = el("div", "cc-group");
    tutte.append(el("p", "ct-group-title", "Tutte"));
    var g0 = el("div", "cc-grid");
    g0.append(catCard(null, "Tutte le attività", "#162b3d", vis));
    tutte.append(g0);
    box.append(tutte);
    var presenti = Object.keys(CAT).filter(function (k) { return vis.some(function (r) { return r.categoria === k; }); });
    ["Mangiare e bere", "Dormire", "Altro"].forEach(function (g) {
      var keys = presenti.filter(function (k) { return CAT[k].gruppo === g; });
      if (!keys.length) return;
      var grp = el("div", "cc-group");
      grp.append(el("p", "ct-group-title", g));
      var grid = el("div", "cc-grid");
      keys.forEach(function (k) {
        grid.append(catCard(k, CAT[k].label, CAT[k].color, vis.filter(function (r) { return r.categoria === k; })));
      });
      grp.append(grid);
      box.append(grp);
    });

    $("ig-count").textContent = vis.length
      ? nf.format(vis.length) + " attività · " + tot.contratto + " con privacy firmata"
      : "";

    // Fasi della categoria scelta (si toccano per filtrare)
    var inCat = filtroCat ? vis.filter(function (r) { return r.categoria === filtroCat; }) : vis;
    $("ig-sel").textContent = filtroCat ? CAT[filtroCat].label : "Tutte le attività";
    var funnel = $("ig-funnel");
    funnel.replaceChildren();
    FASI.forEach(function (f) {
      var n = inCat.filter(function (r) { return inFase(r, f.key); }).length;
      var b = el("button", "stat " + f.cls + (filtroFase === f.key ? " active" : ""));
      b.type = "button";
      b.append(el("strong", null, String(n)), el("span", null, f.label));
      b.addEventListener("click", function () {
        filtroFase = filtroFase === f.key ? null : f.key;
        renderContatti();
      });
      funnel.append(b);
    });

    // Lista
    var q = $("ig-search").value.trim().toLowerCase();
    var canale = $("ig-canale").value;
    var list = inCat.filter(function (r) {
      if (q && [r.nome, r.instagram, r.email, r.telefono, r.indirizzo, r.note].join(" ").toLowerCase().indexOf(q) < 0) return false;
      if (canale && r.canale !== canale) return false;
      return !filtroFase || inFase(r, filtroFase);
    });
    var ul = $("ig-list");
    ul.replaceChildren();
    list.forEach(function (r) { ul.append(card(r)); });
    $("ig-empty").hidden = list.length > 0;
    $("ig-shown").textContent = list.length === inCat.length
      ? list.length + " attività"
      : list.length + " di " + inCat.length + " attività";
  }

  function card(r) {
    var li = el("li", "card ig-card");
    var top = el("div", "ig-top");
    var title = el("div", "card-title");
    title.append(el("h3", null, r.nome));
    var sub = el("div", "cc-sub");
    if (!filtroCat && CAT[r.categoria]) {
      var t = el("span", "cc-cat-tag", CAT[r.categoria].one);
      t.style.setProperty("--c", CAT[r.categoria].color);
      sub.append(t);
    }
    var h = handle(r.instagram);
    if (h) {
      var a = el("a", "ig-handle", "@" + h);
      a.href = "https://instagram.com/" + encodeURIComponent(h);
      a.target = "_blank"; a.rel = "noopener";
      sub.append(a);
    }
    if (r.email) { var m = el("a", null, r.email); m.href = "mailto:" + r.email; sub.append(m); }
    if (r.telefono) { var tl = el("a", null, r.telefono); tl.href = "tel:" + r.telefono.replace(/\s+/g, ""); sub.append(tl); }
    if (r.indirizzo) sub.append(el("span", null, r.indirizzo));
    if (r._inApp) sub.append(el("span", "cc-inapp", "Già nell'app: " + r._inApp));
    if (sub.childNodes.length) title.append(sub);
    var f = faseDi(r);
    var tag = el("span", "state-tag " + FASI.find(function (x) { return x.key === f; }).cls, FASE_TAG[f]);
    top.append(title, tag);
    li.append(top);

    var steps = el("div", "ig-steps");

    // 1. Contattato (con il canale)
    var st = el("div", "ig-step" + (r.messaggio_at ? " done" : ""));
    st.append(el("b", null, "Contattato"));
    if (r.messaggio_at) {
      st.append(el("span", null, fmtDate(r.messaggio_at) + (r.canale ? " · " + CANALI[r.canale] : "")));
      var un = el("button", "btn small ghost", "Annulla");
      un.type = "button";
      un.addEventListener("click", function () { salva(r, { messaggio_at: null, canale: null }); });
      st.append(un);
    } else {
      var ch = el("select");
      Object.keys(CANALI).forEach(function (k) { var o = el("option", null, CANALI[k]); o.value = k; ch.append(o); });
      if (!h && r.email) ch.value = "email";
      var go = el("button", "btn small", "Segna contattato oggi");
      go.type = "button";
      go.addEventListener("click", function () { salva(r, { messaggio_at: new Date().toISOString(), canale: ch.value }); });
      st.append(ch, go);
    }
    steps.append(st);

    // 2. Appuntamento (data/ora + di persona o video)
    var ap = el("div", "ig-step" + (r.appuntamento_at ? " done" : ""));
    ap.append(el("b", null, "Appuntamento"));
    if (r.appuntamento_at) {
      ap.append(el("span", null, fmtDate(r.appuntamento_at, true) + (r.appuntamento_tipo === "video" ? " · videochiamata" : r.appuntamento_tipo === "presenza" ? " · di persona" : "")));
      var undo = el("button", "btn small ghost", "Annulla");
      undo.type = "button";
      undo.addEventListener("click", function () { salva(r, { appuntamento_at: null, appuntamento_tipo: null }); });
      ap.append(undo);
    } else {
      var row = el("div", "ig-appt");
      var dt = el("input"); dt.type = "datetime-local";
      var tipo = el("select");
      [["presenza", "Di persona"], ["video", "Videochiamata"]].forEach(function (o) {
        var opt = el("option", null, o[1]); opt.value = o[0]; tipo.append(opt);
      });
      var ok = el("button", "btn small", "Salva");
      ok.type = "button";
      ok.addEventListener("click", function () {
        if (!dt.value) { toast("Scegli data e ora dell'appuntamento", true); return; }
        var patch = { appuntamento_at: new Date(dt.value).toISOString(), appuntamento_tipo: tipo.value };
        if (!r.messaggio_at) patch.messaggio_at = new Date().toISOString();
        salva(r, patch);
      });
      row.append(dt, tipo, ok);
      ap.append(row);
    }
    steps.append(ap);

    // 3. Privacy firmata
    steps.append(step("Privacy firmata", r.contratto_at ? fmtDate(r.contratto_at) : null,
      r.contratto_at ? "Annulla" : "Segna firmata oggi",
      function () { return salva(r, { contratto_at: r.contratto_at ? null : new Date().toISOString() }); }));
    li.append(steps);

    // Note, Instagram + elimina
    var foot = el("div", "ig-foot");
    var note = el("input", "ig-note");
    note.placeholder = "Note (es. parlato con Marco, richiamare lunedì)";
    note.value = r.note || "";
    note.addEventListener("change", function () { salva(r, { note: note.value.trim() || null }); });
    var ig = el("input", "cc-ig");
    ig.placeholder = "@instagram";
    ig.value = h ? "@" + h : "";
    ig.addEventListener("change", function () { salva(r, { instagram: handle(ig.value) }); });
    var del = el("button", "btn small ghost", "Elimina");
    del.type = "button";
    del.addEventListener("click", async function () {
      if (!confirm("Eliminare " + r.nome + " dalla lista?")) return;
      var res = await db.from("contatti_instagram").delete().eq("id", r.id);
      if (res.error) { toast("Errore: " + res.error.message, true); return; }
      contatti = contatti.filter(function (x) { return x.id !== r.id; });
      renderContatti();
    });
    foot.append(note, ig, del);
    li.append(foot);
    return li;
  }

  function step(label, value, btnText, onClick) {
    var d = el("div", "ig-step" + (value ? " done" : ""));
    d.append(el("b", null, label));
    if (value) d.append(el("span", null, value));
    var b = el("button", "btn small" + (value ? " ghost" : ""), btnText);
    b.type = "button";
    b.addEventListener("click", function () { b.disabled = true; Promise.resolve(onClick()).finally(function () { b.disabled = false; }); });
    d.append(b);
    return d;
  }

  async function aggiungi(righe, selCat) {
    var esistenti = new Set(contatti.map(function (r) { return r.categoria + "|" + r.nome.toLowerCase(); }));
    var nuove = righe.filter(function (r) {
      var k = r.categoria + "|" + r.nome.toLowerCase();
      if (esistenti.has(k)) return false;
      esistenti.add(k); return true;
    });
    if (!nuove.length) return { aggiunti: 0, doppi: righe.length };
    var res = await db.from("contatti_instagram").insert(nuove).select();
    if (res.error) throw res.error;
    (res.data || []).forEach(function (r) { r._inApp = trovaInApp(r.nome, r.categoria); });
    contatti = contatti.concat(res.data || []).sort(function (a, b) { return a.nome.localeCompare(b.nome, "it"); });
    if (selCat !== false) filtroCat = nuove[0].categoria;
    renderContatti();
    return { aggiunti: nuove.length, doppi: righe.length - nuove.length };
  }

  // Le strutture dell'elenco "Inviti email" (agriturismi, hotel, B&B...)
  function catDaTipo(t) {
    var v = String(t || "").toLowerCase().trim();
    if (/agri/.test(v)) return "agriturismo";
    if (/b\s*&\s*b|bed|breakfast|^bnb$/.test(v)) return "bnb";
    if (/hotel|albergo|resid/.test(v)) return "hotel";
    if (/affitta/.test(v)) return "affittacamere";
    if (/casa|vacanz|appart/.test(v)) return "casa_vacanze";
    if (/camp/.test(v)) return "campeggio";
    return "altro";
  }
  async function importaStrutture() {
    var res = await db.from("inviti_strutture").select("nome,tipo,email,telefono,indirizzo,prima_inviata_at");
    if (res.error) throw res.error;
    var righe = (res.data || []).map(function (s) {
      return {
        nome: s.nome, categoria: catDaTipo(s.tipo), email: s.email || null, telefono: s.telefono || null,
        indirizzo: s.indirizzo || null, messaggio_at: s.prima_inviata_at || null,
        canale: s.prima_inviata_at ? "email" : null
      };
    });
    return aggiungi(righe, false);
  }

  function setupContatti() {
    var sel = $("ig-add-cat");
    ["Mangiare e bere", "Dormire", "Altro"].forEach(function (g) {
      var og = el("optgroup"); og.label = g;
      Object.keys(CAT).filter(function (k) { return CAT[k].gruppo === g; }).forEach(function (k) {
        var o = el("option", null, CAT[k].one); o.value = k; og.append(o);
      });
      sel.append(og);
    });
    var fc = $("ig-canale");
    Object.keys(CANALI).forEach(function (k) { var o = el("option", null, "Contattati via " + CANALI[k]); o.value = k; fc.append(o); });
    fc.addEventListener("change", renderContatti);
    $("ig-inapp").addEventListener("change", function () { mostraApp = this.checked; renderContatti(); });
    $("ig-search").addEventListener("input", renderContatti);
    $("ig-add-form").addEventListener("submit", async function (e) {
      e.preventDefault();
      var nome = $("ig-add-nome").value.trim();
      if (!nome) return;
      try {
        var r = await aggiungi([{ nome: nome, categoria: sel.value, instagram: handle($("ig-add-ig").value) }]);
        toast(r.aggiunti ? nome + " aggiunto" : nome + " è già in lista");
        $("ig-add-nome").value = ""; $("ig-add-ig").value = "";
      } catch (err) { toast("Errore: " + (err.message || err), true); }
    });
    $("ig-import-btn").addEventListener("click", async function () {
      var righe = $("ig-import-text").value.split("\n").map(function (l) {
        var p = l.split(/[;\t]/);
        return { nome: (p[0] || "").trim(), categoria: sel.value, instagram: handle(p[1]) };
      }).filter(function (r) { return r.nome; });
      if (!righe.length) { toast("Incolla almeno un nome", true); return; }
      try {
        var r = await aggiungi(righe);
        $("ig-import-result").textContent = "Aggiunti " + r.aggiunti + (r.doppi ? " · già presenti: " + r.doppi : "");
        $("ig-import-text").value = "";
      } catch (err) { toast("Errore: " + (err.message || err), true); }
    });
    $("ig-sync-btn").addEventListener("click", async function () {
      var b = this; b.disabled = true;
      try {
        var r = await importaStrutture();
        $("ig-import-result").textContent = r.aggiunti
          ? "Aggiunte " + r.aggiunti + " strutture dall'elenco email" + (r.doppi ? " · già presenti: " + r.doppi : "")
          : "Sono già tutte in lista";
      } catch (err) { toast("Errore: " + (err.message || err), true); }
      b.disabled = false;
    });
    $("ct-refresh").addEventListener("click", loadContenuti);
  }

  document.addEventListener("vg:admin", function (e) {
    db = e.detail.db;
    toast = e.detail.toast;
    if (!setupContatti.done) { setupContatti(); setupContatti.done = true; }
    loadContenuti();
    loadContatti();
  });
})();
