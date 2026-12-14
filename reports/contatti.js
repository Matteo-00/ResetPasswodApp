// ============================================================
// VISIT GUBBIO — /reports: "Contenuti nell'app" e "Contatti"
// Parte quando reports.js ha verificato che l'utente è admin
// (evento "vg:admin" con il client Supabase già autenticato).
//
// Contatti: UNA sola lista (tabella contatti_instagram, solo admin).
// Ogni attività ha uno stato, i canali già usati e la data dell'ultimo
// contatto. L'email di invito parte dalla scheda del contatto con la
// funzione "gestione-attivita" (azione "invita"), che usa la tabella
// inviti_strutture come registro degli invii (max 60 al giorno).
// ============================================================

(function () {
  "use strict";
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
  function btn(cls, text, onClick) {
    var b = el("button", cls, text);
    b.type = "button";
    if (onClick) b.addEventListener("click", onClick);
    return b;
  }

  function fmtDate(iso, withTime) {
    if (!iso) return "";
    var d = new Date(iso);
    var s = String(d.getDate()).padStart(2, "0") + "/" +
      String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
    if (withTime) s += " ore " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return s;
  }
  function giorni(iso) {
    if (!iso) return null;
    var a = new Date(iso); a.setHours(0, 0, 0, 0);
    var b = new Date(); b.setHours(0, 0, 0, 0);
    return Math.round((b - a) / 86400000);
  }
  function fa(iso) {
    var g = giorni(iso);
    if (g == null) return "";
    return g <= 0 ? "oggi" : g === 1 ? "ieri" : g + " giorni fa";
  }

  // ============================================================ contenuti nell'app
  var GRUPPI = [
    { titolo: "Mangiare", voci: [
      { label: "Ristoranti", tab: "ristoranti" },
      { label: "Pub", luogo: "pub" },
      { label: "Street food", luogo: "streetfood" },
      { label: "Gelaterie", luogo: "gelateria" }
    ] },
    { titolo: "Bere", voci: [
      { label: "Bar", tab: "bar" },
      { label: "Drink room", luogo: "drinkroom" }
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
      { label: "Discoteche", luogo: "discoteca" },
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
  var ATTIVITA = ["Ristoranti", "Pub", "Street food", "Gelaterie", "Bar", "Drink room", "Hotel", "B&B",
    "Agriturismi", "Botteghe", "Sport", "Discoteche"];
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
    $("ct-total").textContent = "Attività inserite (mangiare, bere, dormire, botteghe, sport, discoteche): " + nf.format(attivita);
  }

  // ============================================================ contatti
  var CAT = {
    ristorante: { label: "Ristoranti", one: "Ristorante", color: "#b13b2e", gruppo: "Mangiare e bere" },
    pub: { label: "Pub", one: "Pub", color: "#8d4a1f", gruppo: "Mangiare e bere" },
    bar: { label: "Bar", one: "Bar", color: "#00838f", gruppo: "Mangiare e bere" },
    drinkroom: { label: "Drink room", one: "Drink room", color: "#6a1b9a", gruppo: "Mangiare e bere" },
    gelateria: { label: "Gelaterie", one: "Gelateria", color: "#d81b60", gruppo: "Mangiare e bere" },
    streetfood: { label: "Street food", one: "Street food", color: "#e08a00", gruppo: "Mangiare e bere" },
    agriturismo: { label: "Agriturismi", one: "Agriturismo", color: "#6f9a24", gruppo: "Dormire" },
    hotel: { label: "Hotel", one: "Hotel", color: "#1e6fd9", gruppo: "Dormire" },
    bnb: { label: "B&B", one: "B&B", color: "#00695c", gruppo: "Dormire" },
    affittacamere: { label: "Affittacamere", one: "Affittacamere", color: "#8d6e63", gruppo: "Dormire" },
    casa_vacanze: { label: "Case vacanze", one: "Casa vacanze", color: "#3f51b5", gruppo: "Dormire" },
    campeggio: { label: "Campeggi", one: "Campeggio", color: "#2e7d32", gruppo: "Dormire" },
    negozio: { label: "Botteghe", one: "Bottega", color: "#ad1457", gruppo: "Altro" },
    sport: { label: "Sport", one: "Sport", color: "#5e35b1", gruppo: "Altro" },
    discoteca: { label: "Discoteche", one: "Discoteca", color: "#283593", gruppo: "Altro" },
    altro: { label: "Altro", one: "Altro", color: "#78716c", gruppo: "Altro" }
  };
  var GRUPPI_CAT = ["Mangiare e bere", "Dormire", "Altro"];
  // tipo da usare nel registro degli inviti email
  var TIPO_INVITO = { agriturismo: "agriturismo", hotel: "hotel", bnb: "bnb", affittacamere: "affittacamere",
    casa_vacanze: "casa_vacanze", campeggio: "campeggio" };

  var STATI = {
    da_contattare: { label: "Da contattare", desc: "Non l'abbiamo ancora sentito", color: "#78716c" },
    contattato: { label: "Contattato", desc: "Aspettiamo una risposta", color: "#1e6fd9" },
    trattativa: { label: "In trattativa", desc: "Ha risposto, ci stiamo parlando", color: "#e08a00" },
    aderito: { label: "Ha aderito", desc: "Ha firmato, è dei nostri", color: "#2e7d32" },
    non_interessato: { label: "Non interessato", desc: "Ci ha detto di no", color: "#c62828" },
    non_contattare: { label: "Non contattare", desc: "Abbiamo deciso noi di lasciar stare", color: "#292524" }
  };
  var ORDINE_STATI = ["da_contattare", "contattato", "trattativa", "aderito", "non_interessato", "non_contattare"];

  // icone (tratto, 24x24)
  var ICONE = {
    instagram: '<rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
    email: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    telefono: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    whatsapp: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    persona: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    link: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'
  };
  function icona(nome, cls) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "k-ico" + (cls ? " " + cls : ""));
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONE[nome];
    return s;
  }
  var CANALI = {
    instagram: "Instagram", email: "Email", telefono: "Telefono", whatsapp: "WhatsApp", persona: "Di persona"
  };

  var FILTRI = [
    { key: "dafare", label: "Da fare" },
    { key: "da_contattare", label: "Da contattare" },
    { key: "contattato", label: "Contattati" },
    { key: "trattativa", label: "In trattativa" },
    { key: "aderito", label: "Hanno aderito" },
    { key: "non_interessato", label: "Non interessati" },
    { key: "non_contattare", label: "Non contattare" },
    { key: "tutti", label: "Tutti" }
  ];
  var RICONTATTA_GG = 7;
  var LIMITE_GIORNO = 60; // come LIMITE_INVITI_GIORNO nella funzione
  var PER_CHIAMATA = 25;  // come INVITI_PER_CHIAMATA nella funzione
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  var contatti = [];
  var inviti = [];        // registro degli inviti email (null = tabella non leggibile)
  var filtro = "dafare";
  var filtroCat = "";
  var mostraApp = false;
  var nomiApp = [];
  var aperto = null;      // contatto aperto nella scheda
  var inviando = false;

  // ---------------------------------------------------------- "da fare"
  // Cosa c'è da fare con questo contatto (null = niente per ora).
  function daFare(r) {
    if (r.stato === "trattativa" && r.appuntamento_at) {
      var ore = (new Date(r.appuntamento_at) - Date.now()) / 3600000;
      if (ore < -1) return { ord: 0, msg: "Appuntamento passato (" + fmtDate(r.appuntamento_at) + "): com'è andata?" };
      if (ore < 48) return { ord: 0, msg: "Appuntamento " + quando(r.appuntamento_at) };
      return null;
    }
    if (r.stato === "contattato") {
      var g = giorni(r.ultimo_contatto_at || r.messaggio_at);
      if (g == null || g >= RICONTATTA_GG) {
        return { ord: 1, g: g || 0, msg: g == null ? "Da ricontattare" : "Nessuna risposta da " + g + " giorni: ricontatta" };
      }
      return null;
    }
    if (r.stato === "da_contattare") return { ord: 2, msg: null };
    return null;
  }
  function quando(iso) {
    var g = -giorni(iso);
    var d = new Date(iso);
    var ora = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    return (g === 0 ? "oggi" : g === 1 ? "domani" : fmtDate(iso)) + " alle " + ora;
  }
  function inFiltro(r, key) {
    if (key === "tutti") return true;
    if (key === "dafare") return !!daFare(r);
    return r.stato === key;
  }

  // ---------------------------------------------------------- già nell'app
  var GENERICHE = /\b(ristorante|pizzeria|trattoria|osteria|taverna|locanda|bar|caffe|cafe|pub|hotel|albergo|agriturismo|b ?& ?b|bnb|bed and breakfast|affittacamere|casa vacanze|gelateria|discoteca|da|dal|dai|il|lo|la|le|i|gli|l|del|della|dei|di)\b/g;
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
      [null, db.from("luoghi").select("nome,tipo").in("tipo",
        ["pub", "gelateria", "drinkroom", "discoteca", "streetfood", "bnb", "agriturismo", "negozio", "sport"])]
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

  function handle(v) {
    var h = String(v || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?].*$/, "").replace(/^@/, "");
    return h || null;
  }
  function waLink(tel) {
    var d = String(tel || "").replace(/[^\d+]/g, "").replace(/^\+/, "").replace(/^00/, "");
    if (!d) return null;
    if (d.length <= 10 && /^[03]/.test(d)) d = "39" + d;
    return "https://wa.me/" + d;
  }

  // ---------------------------------------------------------- dati
  async function loadContatti() {
    var res = await db.from("contatti_instagram").select("*").order("nome");
    if (res.error || (res.data && res.data.length && !("stato" in res.data[0]))) {
      var msg = res.error && !/stato|canali|column/.test(res.error.message || "")
        ? "Impossibile leggere i contatti: " + res.error.message
        : "Manca l'aggiornamento del database: esegui supabase_contatti_unificati.sql nel SQL Editor di Supabase.";
      $("k-list").replaceChildren(el("li", "form-error", msg));
      return;
    }
    contatti = res.data || [];
    contatti.forEach(function (r) { r.canali = r.canali || []; });
    try { await loadNomiApp(); } catch (e) { nomiApp = []; }
    contatti.forEach(function (r) { r._inApp = trovaInApp(r.nome, r.categoria); });
    await loadInviti();
    render();
  }

  async function loadInviti() {
    var res = await db.from("inviti_strutture").select("id,nome,email,stato,invii,ultima_inviata_at");
    inviti = res.error ? null : (res.data || []);
  }

  async function salva(r, values, quiet) {
    var res = await db.from("contatti_instagram").update(values).eq("id", r.id);
    if (res.error) {
      toast(/stato|canali/.test(res.error.message) ? "Esegui supabase_contatti_unificati.sql su Supabase" : "Errore: " + res.error.message, true);
      return false;
    }
    Object.assign(r, values);
    if (values.nome !== undefined || values.categoria !== undefined) r._inApp = trovaInApp(r.nome, r.categoria);
    if (!quiet) { render(); if (aperto === r) scheda(r); }
    return true;
  }

  // Stato cambiato: tiene allineato il registro degli inviti email
  // (chi ha detto no o sta già parlando con noi non riceve inviti).
  async function allineaInviti(r) {
    if (!inviti || !r.email) return;
    var e = r.email.trim().toLowerCase();
    var mie = inviti.filter(function (x) { return String(x.email).toLowerCase() === e; });
    if (!mie.length) return;
    var stop = r.stato === "non_interessato" || r.stato === "non_contattare";
    var risp = r.stato === "trattativa" || r.stato === "aderito";
    for (var i = 0; i < mie.length; i++) {
      var x = mie[i];
      var nuovo = stop ? "non_contattare" : risp ? "risposto" : (x.invii > 0 ? "inviata" : "da_inviare");
      if (x.stato === nuovo) continue;
      var res = await db.from("inviti_strutture").update({ stato: nuovo }).eq("id", x.id);
      if (!res.error) x.stato = nuovo;
    }
  }

  async function cambiaStato(r, stato) {
    if (r.stato === stato) return;
    var adesso = new Date().toISOString();
    var patch = { stato: stato };
    if (stato === "aderito" && !r.contratto_at) patch.contratto_at = adesso;
    if (stato !== "aderito" && r.contratto_at) patch.contratto_at = null;
    if (stato !== "da_contattare" && !r.messaggio_at && stato !== "non_contattare") patch.messaggio_at = adesso;
    if (stato === "contattato" && !r.ultimo_contatto_at) patch.ultimo_contatto_at = adesso;
    if (await salva(r, patch)) {
      allineaInviti(r);
      toast(r.nome + ": " + STATI[stato].label.toLowerCase());
    }
  }

  async function contattatoVia(r, canale) {
    var adesso = new Date().toISOString();
    var canali = r.canali.indexOf(canale) >= 0 ? r.canali : r.canali.concat([canale]);
    var patch = { canali: canali, canale: canale, ultimo_contatto_at: adesso };
    if (!r.messaggio_at) patch.messaggio_at = adesso;
    if (r.stato === "da_contattare") patch.stato = "contattato";
    if (await salva(r, patch)) toast(r.nome + ": contattato via " + CANALI[canale] + " oggi");
  }

  // ---------------------------------------------------------- inviti email
  var giornoRoma = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome" });
  function oggi(iso) { return !!iso && giornoRoma.format(new Date(iso)) === giornoRoma.format(new Date()); }
  function restanoOggi() {
    var s = new Set();
    (inviti || []).forEach(function (x) { if (oggi(x.ultima_inviata_at)) s.add(String(x.email).toLowerCase()); });
    return Math.max(0, LIMITE_GIORNO - s.size);
  }
  function invitiDi(email) {
    var e = String(email || "").trim().toLowerCase();
    return (inviti || []).filter(function (x) { return String(x.email).toLowerCase() === e; });
  }
  function puoRicevereInvito(r) {
    return !!(r.email && EMAIL_RE.test(r.email.trim()) &&
      (r.stato === "da_contattare" || r.stato === "contattato"));
  }
  // riga nel registro inviti per questo contatto (la crea se manca)
  async function rigaInvito(r) {
    var e = r.email.trim().toLowerCase();
    var mia = invitiDi(e).filter(function (x) { return x.nome.toLowerCase() === r.nome.toLowerCase(); })[0];
    if (mia) {
      if (mia.stato !== "da_inviare" && mia.stato !== "inviata") {
        var st = mia.invii > 0 ? "inviata" : "da_inviare";
        var u = await db.from("inviti_strutture").update({ stato: st }).eq("id", mia.id);
        if (u.error) throw u.error;
        mia.stato = st;
      }
      return mia;
    }
    var res = await db.from("inviti_strutture").insert({
      nome: r.nome, tipo: TIPO_INVITO[r.categoria] || "altro", email: e,
      telefono: r.telefono || null, indirizzo: r.indirizzo || null, fonte: "contatti"
    }).select("id,nome,email,stato,invii,ultima_inviata_at").single();
    if (res.error) throw res.error;
    inviti.push(res.data);
    return res.data;
  }

  function msgLimite() {
    return "Per oggi sono già partiti " + LIMITE_GIORNO + " inviti, il massimo giornaliero " +
      "(serve a non finire nello spam). Domani potrai inviare i prossimi.";
  }

  // Invia l'invito ai contatti indicati (uno per indirizzo email).
  async function invia(lista, domanda) {
    if (inviando) return;
    if (inviti === null) { toast("Registro inviti non disponibile: controlla supabase_inviti_strutture.sql", true); return; }
    var restano = restanoOggi();
    if (!restano) { alert(msgLimite()); return; }
    var visti = new Set(), scelti = [];
    lista.forEach(function (r) {
      if (!puoRicevereInvito(r)) return;
      var e = r.email.trim().toLowerCase();
      if (visti.has(e)) return;
      visti.add(e); scelti.push(r);
    });
    if (!scelti.length) { toast("Nessuno a cui inviare l'invito", true); return; }
    var oltre = Math.max(0, scelti.length - restano);
    scelti = scelti.slice(0, restano);
    if (!confirm(domanda + "\n\nPartono ora " + scelti.length + (scelti.length === 1 ? " email" : " email") +
      " da info@visitgubbio.eu." + (oltre ? "\nOggi ne puoi inviare ancora " + restano + ": le altre " + oltre + " domani." : ""))) return;

    inviando = true;
    renderInvio();
    var inviate = 0, errore = "";
    try {
      var ids = [];
      for (var i = 0; i < scelti.length; i++) ids.push((await rigaInvito(scelti[i])).id);
      for (var j = 0; j < ids.length; j += PER_CHIAMATA) {
        setProgresso(inviate, ids.length);
        var res = await db.functions.invoke("gestione-attivita", { body: { azione: "invita", ids: ids.slice(j, j + PER_CHIAMATA) } });
        if (res.error) {
          var msg = res.error.message;
          try { msg = (await res.error.context.json()).error || msg; } catch (e) {}
          errore = msg; break;
        }
        inviate += (res.data && res.data.inviate) || 0;
        if (res.data && res.data.limite_raggiunto) { errore = msgLimite(); break; }
        if (j + PER_CHIAMATA < ids.length) await new Promise(function (ok) { setTimeout(ok, 1200); });
      }
    } catch (e) {
      errore = String(e && e.message || e);
    }
    await loadInviti();
    // segna "contattato via email" chi l'ha ricevuta oggi
    var adesso = new Date().toISOString();
    var lavori = [];
    contatti.forEach(function (r) {
      if (!r.email) return;
      var ricevuta = invitiDi(r.email).some(function (x) { return oggi(x.ultima_inviata_at); });
      if (!ricevuta || !visti.has(r.email.trim().toLowerCase())) return;
      var patch = { ultimo_contatto_at: adesso, canale: "email" };
      if (r.canali.indexOf("email") < 0) patch.canali = r.canali.concat(["email"]);
      if (!r.messaggio_at) patch.messaggio_at = adesso;
      if (r.stato === "da_contattare") patch.stato = "contattato";
      lavori.push(salva(r, patch, true));
    });
    await Promise.all(lavori);
    inviando = false;
    $("k-progress").hidden = true;
    render();
    if (aperto) scheda(aperto);
    if (errore) toast((inviate ? "Inviate " + inviate + " email. " : "") + errore, true);
    else toast(inviate === 1 ? "Email di invito inviata" : "Inviate " + inviate + " email di invito");
  }
  function setProgresso(n, tot) {
    $("k-progress").hidden = false;
    $("k-progress-bar").style.width = (tot ? Math.round(n * 100 / tot) : 0) + "%";
    $("k-progress-text").textContent = "Invio in corso… " + n + " / " + tot;
  }

  async function anteprima(r) {
    var gruppo = r && r.email ? invitiDi(r.email) : [];
    var nomi = gruppo.length ? gruppo.map(function (x) { return x.nome; }) : [r ? r.nome : "La vostra struttura"];
    if (r && nomi.indexOf(r.nome) < 0) nomi.push(r.nome);
    $("pv-from").textContent = "Visit Gubbio <info@visitgubbio.eu>";
    $("pv-to").textContent = r && r.email ? r.email : "(email della struttura)";
    $("pv-subject").textContent = "…";
    $("pv-frame").srcdoc = "<p style='font-family:sans-serif;color:#736c64;padding:24px'>Caricamento…</p>";
    $("preview").hidden = false;
    try {
      var res = await db.functions.invoke("gestione-attivita", {
        body: { azione: "anteprima_invito", nomi: nomi, promemoria: gruppo.some(function (x) { return x.invii > 0; }) }
      });
      if (res.error) throw res.error;
      $("pv-subject").textContent = res.data.subject;
      $("pv-frame").srcdoc = '<meta charset="utf-8"><body style="margin:0">' + res.data.html + "</body>";
    } catch (e) {
      $("preview").hidden = true;
      toast("Anteprima non disponibile: " + (e.message || e), true);
    }
  }

  // ---------------------------------------------------------- lista
  function visibili() {
    return contatti.filter(function (r) {
      if (!mostraApp && r._inApp) return false;
      return !filtroCat || r.categoria === filtroCat;
    });
  }

  function ordina(list) {
    if (filtro === "dafare") {
      return list.map(function (r) { return { r: r, t: daFare(r) }; }).sort(function (a, b) {
        if (a.t.ord !== b.t.ord) return a.t.ord - b.t.ord;
        if (a.t.ord === 0) return new Date(a.r.appuntamento_at) - new Date(b.r.appuntamento_at);
        if (a.t.ord === 1 && a.t.g !== b.t.g) return b.t.g - a.t.g;
        return a.r.nome.localeCompare(b.r.nome, "it");
      }).map(function (x) { return x.r; });
    }
    return list.slice().sort(function (a, b) { return a.nome.localeCompare(b.nome, "it"); });
  }

  function render() {
    var vis = visibili();
    var nApp = contatti.filter(function (r) { return r._inApp; }).length;
    $("k-inapp").parentNode.hidden = !nApp;
    $("k-inapp-n").textContent = String(nApp);

    // Riepilogo in Home (su tutte le categorie)
    var tutte = contatti.filter(function (r) { return mostraApp || !r._inApp; });
    var c = function (k) { return tutte.filter(function (r) { return inFiltro(r, k); }).length; };
    document.dispatchEvent(new CustomEvent("vg:summary", { detail: { key: "contatti", items: [
      [c("dafare"), "Da fare", "s-wait15"], [c("contattato"), "In attesa di risposta", "s-sent"],
      [c("trattativa"), "In trattativa", "s-wait7"], [c("aderito"), "Hanno aderito", "s-ok"]] } }));

    // Filtri per stato, con i numeri
    var box = $("k-filtri");
    box.replaceChildren();
    FILTRI.forEach(function (f) {
      var n = vis.filter(function (r) { return inFiltro(r, f.key); }).length;
      var b = btn("k-filtro" + (filtro === f.key ? " active" : ""), null, function () {
        filtro = f.key; render(); $("k-list").scrollIntoView({ block: "nearest" });
      });
      b.dataset.k = f.key;
      if (STATI[f.key]) b.style.setProperty("--sc", STATI[f.key].color);
      b.append(el("strong", null, nf.format(n)), el("span", null, f.label));
      box.append(b);
    });

    // Categorie (con i numeri)
    var sel = $("k-cat");
    var cur = filtroCat;
    sel.replaceChildren();
    var tot = contatti.filter(function (r) { return mostraApp || !r._inApp; });
    var o0 = el("option", null, "Tutte le categorie (" + tot.length + ")"); o0.value = ""; sel.append(o0);
    GRUPPI_CAT.forEach(function (g) {
      var og = el("optgroup"); og.label = g;
      Object.keys(CAT).filter(function (k) { return CAT[k].gruppo === g; }).forEach(function (k) {
        var n = tot.filter(function (r) { return r.categoria === k; }).length;
        if (!n && k !== cur) return;
        var o = el("option", null, CAT[k].label + " (" + n + ")"); o.value = k; og.append(o);
      });
      if (og.childNodes.length) sel.append(og);
    });
    sel.value = cur;

    // Lista
    var q = $("k-search").value.trim().toLowerCase();
    var list = vis.filter(function (r) {
      if (q && [r.nome, r.instagram, r.email, r.telefono, r.indirizzo, r.note].join(" ").toLowerCase().indexOf(q) < 0) return false;
      return inFiltro(r, filtro);
    });
    list = ordina(list);
    var ul = $("k-list");
    ul.replaceChildren();
    list.forEach(function (r) { ul.append(riga(r)); });
    $("k-empty").hidden = list.length > 0;
    $("k-empty").textContent = filtro === "dafare" && !q
      ? "Niente da fare per ora 🎉 Nessuno da contattare o da ricontattare."
      : "Nessun contatto con questi filtri.";
    var fl = FILTRI.filter(function (f) { return f.key === filtro; })[0].label;
    $("k-shown").textContent = list.length + (list.length === 1 ? " contatto" : " contatti") + " · " + fl +
      (filtroCat ? " · " + CAT[filtroCat].label : "") + (filtro === "dafare" ? " (prima gli appuntamenti, poi chi è da ricontattare)" : "");

    renderInvio();
  }

  function riga(r) {
    var li = el("li");
    var b = btn("k-row");
    var st = STATI[r.stato] || STATI.da_contattare;
    b.style.setProperty("--sc", st.color);
    var main = el("div", "k-main");
    main.append(el("span", "k-name", r.nome));
    var meta = el("div", "k-meta");
    var cat = CAT[r.categoria] || CAT.altro;
    var ct = el("span", "k-cat", cat.one); ct.style.setProperty("--c", cat.color);
    meta.append(ct);
    if (r.canali.length) {
      var ch = el("span", "k-chs");
      ORDINE_CANALI.forEach(function (k) {
        if (r.canali.indexOf(k) < 0) return;
        var i = icona(k); i.setAttribute("aria-label", CANALI[k]);
        var w = el("span", "k-ch"); w.title = "Contattato via " + CANALI[k]; w.append(i);
        ch.append(w);
      });
      meta.append(ch);
    }
    var t = daFare(r);
    if (r.stato === "trattativa" && r.appuntamento_at) {
      if (!t) meta.append(el("span", null, "Appuntamento " + fmtDate(r.appuntamento_at, true)));
    } else if (r.ultimo_contatto_at && r.stato !== "da_contattare") meta.append(el("span", null, "Ultimo contatto " + fa(r.ultimo_contatto_at)));
    if (r._inApp) meta.append(el("span", "k-inapp-tag", "Già nell'app"));
    main.append(meta);
    if (t && t.msg) main.append(el("span", "k-todo", t.msg));
    if (r.note) main.append(el("span", "k-note", r.note));
    var pill = el("span", "k-pill", st.label);
    b.append(main, pill);
    b.addEventListener("click", function () { scheda(r); });
    li.append(b);
    return li;
  }
  var ORDINE_CANALI = ["instagram", "email", "telefono", "whatsapp", "persona"];

  function renderInvio() {
    var box = $("k-invio");
    if (!box) return;
    var lista = visibili().filter(function (r) { return r.stato === "da_contattare" && puoRicevereInvito(r); });
    var email = new Set(lista.map(function (r) { return r.email.trim().toLowerCase(); })).size;
    var restano = restanoOggi();
    $("k-invio-text").textContent = inviti === null
      ? "Registro inviti non disponibile."
      : email
        ? email + (email === 1 ? " attività" : " attività") + " da contattare " + (filtroCat ? "(" + CAT[filtroCat].label + ") " : "") +
          "hanno l'email. Oggi puoi inviare ancora " + restano + " inviti su " + LIMITE_GIORNO + "."
        : "Nessuna attività da contattare con l'email" + (filtroCat ? " in " + CAT[filtroCat].label : "") + ".";
    var b = $("k-invio-btn");
    b.disabled = inviando || !email || !restano || inviti === null;
    b.textContent = !restano ? "Limite di oggi raggiunto" : "Invia l'invito a " + Math.min(email, restano);
  }

  // ---------------------------------------------------------- scheda
  function apri() {
    $("k-sheet").hidden = false;
    document.body.classList.add("k-lock");
  }
  function chiudi() {
    $("k-sheet").hidden = true;
    document.body.classList.remove("k-lock");
    aperto = null;
  }

  function sezione(titolo, sub) {
    var s = el("section", "k-sec");
    if (titolo) s.append(el("h3", "k-sec-title", titolo));
    if (sub) s.append(el("p", "k-sec-sub", sub));
    return s;
  }

  function scheda(r) {
    aperto = r;
    var box = $("k-sheet-body");
    var scroll = box.scrollTop;
    box.replaceChildren();
    var cat = CAT[r.categoria] || CAT.altro;
    var st = STATI[r.stato] || STATI.da_contattare;

    // intestazione
    $("k-sheet-title").textContent = r.nome;
    var sub = $("k-sheet-sub");
    sub.replaceChildren();
    var ct = el("span", "k-cat", cat.one); ct.style.setProperty("--c", cat.color);
    var pill = el("span", "k-pill", st.label); pill.style.setProperty("--sc", st.color);
    sub.append(ct, pill);
    if (r._inApp) sub.append(el("span", "k-inapp-tag", "Già nell'app: " + r._inApp));

    // 1. stato
    var s1 = sezione("A che punto siamo?");
    var grid = el("div", "k-stati");
    ORDINE_STATI.forEach(function (k) {
      var b = btn("k-stato" + (r.stato === k ? " active" : ""), null, function () {
        if (k === "non_contattare" && !confirm(r.nome + ": non lo contattiamo più (niente email di invito). Confermi?")) return;
        cambiaStato(r, k);
      });
      b.style.setProperty("--sc", STATI[k].color);
      b.append(el("strong", null, STATI[k].label), el("span", null, STATI[k].desc));
      grid.append(b);
    });
    s1.append(grid);
    if (r.stato === "trattativa") s1.append(appuntamento(r));
    if (r.stato === "aderito" && r.contratto_at) s1.append(el("p", "k-sec-sub", "Ha aderito il " + fmtDate(r.contratto_at) + "."));
    box.append(s1);

    // 2. registra un contatto
    var s2 = sezione("L'ho appena contattato via…", r.ultimo_contatto_at
      ? "Ultimo contatto: " + fmtDate(r.ultimo_contatto_at) + " (" + fa(r.ultimo_contatto_at) + ")"
      : "Tocca il canale che hai usato: si segna la data di oggi.");
    var chs = el("div", "k-canali");
    ORDINE_CANALI.forEach(function (k) {
      var usato = r.canali.indexOf(k) >= 0;
      var b = btn("k-canale" + (usato ? " used" : ""), null, function () { contattatoVia(r, k); });
      b.append(icona(k), el("span", null, CANALI[k]));
      chs.append(b);
    });
    s2.append(chs);
    if (r.canali.length) {
      var usati = el("div", "k-usati");
      usati.append(el("span", null, "Canali usati:"));
      r.canali.forEach(function (k) {
        var c = el("span", "k-chip");
        c.append(icona(k), document.createTextNode(CANALI[k] || k));
        var x = btn("k-chip-x");
        x.setAttribute("aria-label", "Togli " + (CANALI[k] || k));
        x.title = "Togli";
        x.append(icona("x"));
        x.addEventListener("click", function () {
          salva(r, { canali: r.canali.filter(function (y) { return y !== k; }) });
        });
        c.append(x);
        usati.append(c);
      });
      s2.append(usati);
    }
    box.append(s2);

    // 3. email di invito
    if (r.email && (r.stato === "da_contattare" || r.stato === "contattato")) {
      var g = invitiDi(r.email);
      var n = g.reduce(function (a, x) { return Math.max(a, x.invii || 0); }, 0);
      var ult = g.map(function (x) { return x.ultima_inviata_at; }).filter(Boolean).sort().pop();
      var s3 = sezione("Email di invito a Visit Gubbio", n
        ? "Inviata " + (n === 1 ? "1 volta" : n + " volte") + ", l'ultima il " + fmtDate(ult) + " (" + fa(ult) + ")."
        : "Non ancora inviata a " + r.email + ".");
      var row = el("div", "k-btns");
      var bi = btn("btn primary", n ? "Rimanda (promemoria)" : "Invia l'invito", function () {
        invia([r], (n ? "Rimandare l'invito a " : "Inviare l'invito a ") + r.nome + " (" + r.email + ")?");
      });
      bi.disabled = inviando || !EMAIL_RE.test(r.email.trim());
      row.append(bi, btn("btn", "Vedi l'email", function () { anteprima(r); }));
      s3.append(row);
      box.append(s3);
    }

    // 4. recapiti
    var s4 = sezione("Recapiti");
    var f = el("div", "k-fields");
    var h = handle(r.instagram);
    f.append(
      campo("Nome", r.nome, function (v) { if (v) salva(r, { nome: v }); }),
      selCategoria(r),
      campo("Instagram", h ? "@" + h : "", function (v) { salva(r, { instagram: handle(v) }); }, "@profilo",
        h ? ["Apri", "https://instagram.com/" + encodeURIComponent(h)] : null),
      campo("Email", r.email || "", function (v) {
        if (v && !EMAIL_RE.test(v)) { toast("Email non valida", true); scheda(r); return; }
        salva(r, { email: v ? v.toLowerCase() : null });
      }, "nome@esempio.it", r.email ? ["Scrivi", "mailto:" + r.email] : null, "email"),
      campo("Telefono", r.telefono || "", function (v) { salva(r, { telefono: v || null }); }, "es. 075 123456",
        r.telefono ? ["Chiama", "tel:" + r.telefono.replace(/\s+/g, ""), "WhatsApp", waLink(r.telefono)] : null, "tel"),
      campo("Indirizzo", r.indirizzo || "", function (v) { salva(r, { indirizzo: v || null }); }, "via, frazione…")
    );
    s4.append(f);
    box.append(s4);

    // 5. note
    var s5 = sezione("Note");
    var note = el("textarea", "k-note-in");
    note.rows = 3;
    note.placeholder = "es. parlato con Marco, richiamare lunedì dopo le 15";
    note.value = r.note || "";
    note.addEventListener("change", function () { salva(r, { note: note.value.trim() || null }); });
    s5.append(note);
    box.append(s5);

    var foot = el("div", "k-sheet-foot");
    foot.append(btn("btn ghost k-del", "Elimina contatto", async function () {
      if (!confirm("Eliminare " + r.nome + " dalla lista contatti?")) return;
      var res = await db.from("contatti_instagram").delete().eq("id", r.id);
      if (res.error) { toast("Errore: " + res.error.message, true); return; }
      contatti = contatti.filter(function (x) { return x.id !== r.id; });
      chiudi();
      render();
    }));
    box.append(foot);

    if ($("k-sheet").hidden) { apri(); box.scrollTop = 0; }
    else box.scrollTop = scroll;
  }

  function campo(label, value, onSave, ph, links, type) {
    var l = el("label", "k-field");
    l.append(el("span", null, label));
    var wrap = el("div", "k-field-row");
    var i = el("input");
    i.value = value;
    if (ph) i.placeholder = ph;
    if (type) i.type = type;
    i.addEventListener("change", function () { onSave(i.value.trim()); });
    wrap.append(i);
    for (var k = 0; links && k < links.length; k += 2) {
      if (!links[k + 1]) continue;
      var a = el("a", "k-link", links[k]);
      a.href = links[k + 1];
      if (/^https?:/.test(links[k + 1])) { a.target = "_blank"; a.rel = "noopener"; }
      wrap.append(a);
    }
    l.append(wrap);
    return l;
  }

  function selCategoria(r) {
    var l = el("label", "k-field");
    l.append(el("span", null, "Categoria"));
    var s = el("select");
    riempiCategorie(s);
    s.value = r.categoria;
    s.addEventListener("change", function () { salva(r, { categoria: s.value }); });
    l.append(s);
    return l;
  }
  function riempiCategorie(s) {
    GRUPPI_CAT.forEach(function (g) {
      var og = el("optgroup"); og.label = g;
      Object.keys(CAT).filter(function (k) { return CAT[k].gruppo === g; }).forEach(function (k) {
        var o = el("option", null, CAT[k].one); o.value = k; og.append(o);
      });
      s.append(og);
    });
  }

  function appuntamento(r) {
    var w = el("div", "k-appt");
    w.append(el("span", "k-appt-l", "Appuntamento"));
    var dt = el("input"); dt.type = "datetime-local";
    if (r.appuntamento_at) {
      var d = new Date(r.appuntamento_at);
      dt.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
    var tipo = el("select");
    [["presenza", "Di persona"], ["video", "Videochiamata"]].forEach(function (o) {
      var opt = el("option", null, o[1]); opt.value = o[0]; tipo.append(opt);
    });
    tipo.value = r.appuntamento_tipo || "presenza";
    var save = function () {
      salva(r, { appuntamento_at: dt.value ? new Date(dt.value).toISOString() : null, appuntamento_tipo: dt.value ? tipo.value : null });
    };
    dt.addEventListener("change", save);
    tipo.addEventListener("change", function () { if (dt.value) save(); });
    w.append(dt, tipo);
    return w;
  }

  // ---------------------------------------------------------- nuovo contatto
  function nuovo() {
    aperto = null;
    $("k-sheet-title").textContent = "Nuovo contatto";
    $("k-sheet-sub").replaceChildren();
    var box = $("k-sheet-body");
    box.replaceChildren();
    var form = el("form", "k-new");
    var nome = el("input"); nome.required = true; nome.placeholder = "es. Trattoria da Mario";
    var cat = el("select"); riempiCategorie(cat); cat.value = filtroCat || "ristorante";
    var ig = el("input"); ig.placeholder = "@profilo (facoltativo)";
    var em = el("input"); em.type = "email"; em.placeholder = "facoltativa";
    var tel = el("input"); tel.type = "tel"; tel.placeholder = "facoltativo";
    [["Nome dell'attività *", nome], ["Categoria", cat], ["Instagram", ig], ["Email", em], ["Telefono", tel]].forEach(function (x) {
      var l = el("label", "k-field"); l.append(el("span", null, x[0]), x[1]); form.append(l);
    });
    var ok = el("button", "btn primary big", "Aggiungi");
    ok.type = "submit";
    form.append(ok);
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var e1 = em.value.trim().toLowerCase();
      if (e1 && !EMAIL_RE.test(e1)) { toast("Email non valida", true); return; }
      try {
        var r = await aggiungi([{ nome: nome.value.trim(), categoria: cat.value, instagram: handle(ig.value), email: e1 || null, telefono: tel.value.trim() || null }]);
        if (!r.nuovi.length) { toast(nome.value.trim() + " è già in lista", true); return; }
        toast(r.nuovi[0].nome + " aggiunto");
        scheda(r.nuovi[0]);
      } catch (err) { toast("Errore: " + (err.message || err), true); }
    });
    box.append(form);
    apri();
    nome.focus();
  }

  async function aggiungi(righe) {
    var esistenti = new Set(contatti.map(function (r) { return r.categoria + "|" + r.nome.toLowerCase(); }));
    var nuove = righe.filter(function (r) {
      var k = r.categoria + "|" + r.nome.toLowerCase();
      if (!r.nome || esistenti.has(k)) return false;
      esistenti.add(k); return true;
    });
    if (!nuove.length) return { nuovi: [], doppi: righe.length };
    var res = await db.from("contatti_instagram").insert(nuove).select();
    if (res.error) throw res.error;
    var out = res.data || [];
    out.forEach(function (r) { r.canali = r.canali || []; r._inApp = trovaInApp(r.nome, r.categoria); });
    contatti = contatti.concat(out);
    render();
    return { nuovi: out, doppi: righe.length - nuove.length };
  }

  // riga incollata: "Nome; @instagram; email; telefono" (in qualsiasi ordine dopo il nome)
  function leggiRiga(line, categoria) {
    var p = line.split(/[;\t]/).map(function (x) { return x.trim(); });
    var r = { nome: p[0] || "", categoria: categoria, instagram: null, email: null, telefono: null };
    p.slice(1).forEach(function (x) {
      if (!x) return;
      if (EMAIL_RE.test(x)) r.email = x.toLowerCase();
      else if (/^[\d\s+/.-]{6,}$/.test(x)) r.telefono = x;
      else if (/^@|instagram\.com/i.test(x) || /^[\w.]+$/.test(x)) r.instagram = handle(x);
    });
    return r;
  }

  // ---------------------------------------------------------- avvio
  function setup() {
    $("k-search").addEventListener("input", render);
    $("k-cat").addEventListener("change", function () { filtroCat = this.value; render(); });
    $("k-inapp").addEventListener("change", function () { mostraApp = this.checked; render(); });
    $("k-new-btn").addEventListener("click", nuovo);
    $("k-sheet-close").addEventListener("click", chiudi);
    $("k-sheet").addEventListener("click", function (e) { if (e.target === $("k-sheet")) chiudi(); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("preview").hidden) { $("preview").hidden = true; return; }
      if (!$("k-sheet").hidden) chiudi();
    });
    $("k-invio-btn").addEventListener("click", function () {
      var lista = visibili().filter(function (r) { return r.stato === "da_contattare" && puoRicevereInvito(r); })
        .sort(function (a, b) { return a.nome.localeCompare(b.nome, "it"); });
      invia(lista, "Inviare l'email di invito alle attività \"Da contattare\" che hanno l'email" +
        (filtroCat ? " (" + CAT[filtroCat].label + ")" : "") + ", in ordine alfabetico?");
    });
    $("k-invio-pv").addEventListener("click", function () {
      var r = visibili().filter(function (x) { return x.stato === "da_contattare" && puoRicevereInvito(x); })[0];
      anteprima(r || null);
    });
    $("pv-close").addEventListener("click", function () { $("preview").hidden = true; });
    $("preview").addEventListener("click", function (e) { if (e.target === $("preview")) $("preview").hidden = true; });

    var ic = $("k-import-cat");
    riempiCategorie(ic);
    $("k-import-btn").addEventListener("click", async function () {
      var righe = $("k-import-text").value.split(/\r?\n/).map(function (l) { return leggiRiga(l, ic.value); })
        .filter(function (r) { return r.nome; });
      if (!righe.length) { toast("Incolla almeno un nome", true); return; }
      try {
        var r = await aggiungi(righe);
        $("k-import-result").textContent = "Aggiunti " + r.nuovi.length + (r.doppi ? " · già in lista: " + r.doppi : "");
        $("k-import-text").value = "";
      } catch (err) { toast("Errore: " + (err.message || err), true); }
    });
    $("ct-refresh").addEventListener("click", loadContenuti);
  }

  document.addEventListener("vg:admin", function (e) {
    db = e.detail.db;
    toast = e.detail.toast;
    if (!setup.done) { setup(); setup.done = true; }
    loadContenuti();
    loadContatti();
  });
})();
