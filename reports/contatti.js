// ============================================================
// VISIT GUBBIO — /reports: "Contenuti nell'app" e "Contatti Instagram"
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

  // ============================================================ contatti instagram
  var CAT = {
    ristorante: { label: "Ristoranti", one: "Ristorante", color: "#b13b2e" },
    bar: { label: "Bar", one: "Bar", color: "#00838f" },
    streetfood: { label: "Street food", one: "Street food", color: "#e08a00" },
    altro: { label: "Altro", one: "Altro", color: "#78716c" }
  };
  var FASI = [
    { key: "da_contattare", label: "Da contattare", cls: "s-todo" },
    { key: "messaggio", label: "Messaggio inviato", cls: "s-sent" },
    { key: "appuntamento", label: "Appuntamento preso", cls: "s-wait7" },
    { key: "contratto", label: "Privacy firmata", cls: "s-ok" }
  ];
  var contatti = [];
  var filtroCat = "ristorante";
  var filtroFase = null;

  function faseDi(r) {
    if (r.contratto_at) return "contratto";
    if (r.appuntamento_at) return "appuntamento";
    if (r.messaggio_at) return "messaggio";
    return "da_contattare";
  }

  function handle(v) {
    var h = String(v || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?].*$/, "").replace(/^@/, "");
    return h || null;
  }

  async function loadContatti() {
    var res = await db.from("contatti_instagram").select("*").order("nome");
    if (res.error) {
      var msg = /contatti_instagram/.test(res.error.message || "")
        ? "Manca la tabella dei contatti: esegui supabase_contatti_instagram.sql su Supabase."
        : "Impossibile leggere i contatti: " + res.error.message;
      $("ig-list").replaceChildren(el("li", "form-error", msg));
      return;
    }
    contatti = res.data || [];
    renderContatti();
  }

  async function salva(r, values) {
    var res = await db.from("contatti_instagram").update(values).eq("id", r.id);
    if (res.error) { toast("Errore: " + res.error.message, true); return false; }
    Object.assign(r, values);
    renderContatti();
    return true;
  }

  function renderContatti() {
    (function () {
      var c = { messaggio: 0, appuntamento: 0, contratto: 0 };
      contatti.forEach(function (r) {
        var i = FASI.findIndex(function (x) { return x.key === faseDi(r); });
        if (i >= 1) c.messaggio++; if (i >= 2) c.appuntamento++; if (i >= 3) c.contratto++;
      });
      document.dispatchEvent(new CustomEvent("vg:summary", { detail: { key: "instagram", items: [
        [contatti.length, "Locali in lista", "s-all"], [c.messaggio, "Messaggi inviati", "s-sent"],
        [c.appuntamento, "Appuntamenti", "s-wait7"], [c.contratto, "Privacy firmate", "s-ok"]] } }));
    })();
    // Contatori per fase (della categoria scelta)
    var inCat = contatti.filter(function (r) { return r.categoria === filtroCat; });
    var funnel = $("ig-funnel");
    funnel.replaceChildren();
    FASI.forEach(function (f) {
      // "Messaggio inviato" conta anche chi poi è andato avanti
      var idx = FASI.indexOf(f);
      var n = inCat.filter(function (r) {
        var i = FASI.findIndex(function (x) { return x.key === faseDi(r); });
        return f.key === "da_contattare" ? i === 0 : i >= idx;
      }).length;
      var b = el("button", "stat " + f.cls + (filtroFase === f.key ? " active" : ""));
      b.type = "button";
      b.append(el("strong", null, String(n)), el("span", null, f.label));
      b.addEventListener("click", function () {
        filtroFase = filtroFase === f.key ? null : f.key;
        renderContatti();
      });
      funnel.append(b);
    });

    // Categorie
    var cats = $("ig-cats");
    cats.replaceChildren();
    Object.keys(CAT).forEach(function (k) {
      var n = contatti.filter(function (r) { return r.categoria === k; }).length;
      var c = el("button", "chip" + (filtroCat === k ? " active" : ""), CAT[k].label + " (" + n + ")");
      c.type = "button";
      c.style.setProperty("--c", CAT[k].color);
      c.addEventListener("click", function () { filtroCat = k; filtroFase = null; renderContatti(); });
      cats.append(c);
    });
    $("ig-count").textContent = contatti.length
      ? nf.format(contatti.length) + " locali · " + contatti.filter(function (r) { return r.contratto_at; }).length + " con privacy firmata"
      : "";

    // Lista
    var q = $("ig-search").value.trim().toLowerCase();
    var list = inCat.filter(function (r) {
      if (q && (r.nome + " " + (r.instagram || "")).toLowerCase().indexOf(q) < 0) return false;
      if (!filtroFase) return true;
      var i = FASI.findIndex(function (x) { return x.key === faseDi(r); });
      var j = FASI.findIndex(function (x) { return x.key === filtroFase; });
      return filtroFase === "da_contattare" ? i === 0 : i >= j;
    });
    var ul = $("ig-list");
    ul.replaceChildren();
    list.forEach(function (r) { ul.append(card(r)); });
    $("ig-empty").hidden = list.length > 0;
  }

  function card(r) {
    var li = el("li", "card ig-card");
    var top = el("div", "ig-top");
    var title = el("div", "card-title");
    title.append(el("h3", null, r.nome));
    var h = handle(r.instagram);
    if (h) {
      var a = el("a", "ig-handle", "@" + h);
      a.href = "https://instagram.com/" + encodeURIComponent(h);
      a.target = "_blank"; a.rel = "noopener";
      title.append(a);
    }
    var f = FASI.find(function (x) { return x.key === faseDi(r); });
    var tag = el("span", "state-tag " + f.cls, f.label);
    top.append(title, tag);
    li.append(top);

    var steps = el("div", "ig-steps");

    // 1. Messaggio
    steps.append(step("Messaggio inviato", r.messaggio_at ? fmtDate(r.messaggio_at) : null,
      r.messaggio_at ? "Annulla" : "Segna inviato oggi",
      function () { return salva(r, { messaggio_at: r.messaggio_at ? null : new Date().toISOString() }); }));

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

    // Note + elimina
    var foot = el("div", "ig-foot");
    var note = el("input", "ig-note");
    note.placeholder = "Note (es. parlato con Marco, richiamare lunedì)";
    note.value = r.note || "";
    note.addEventListener("change", function () { salva(r, { note: note.value.trim() || null }); });
    var del = el("button", "btn small ghost", "Elimina");
    del.type = "button";
    del.addEventListener("click", async function () {
      if (!confirm("Eliminare " + r.nome + " dalla lista?")) return;
      var res = await db.from("contatti_instagram").delete().eq("id", r.id);
      if (res.error) { toast("Errore: " + res.error.message, true); return; }
      contatti = contatti.filter(function (x) { return x.id !== r.id; });
      renderContatti();
    });
    foot.append(note, del);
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

  async function aggiungi(righe) {
    var esistenti = new Set(contatti.map(function (r) { return r.categoria + "|" + r.nome.toLowerCase(); }));
    var nuove = righe.filter(function (r) {
      var k = r.categoria + "|" + r.nome.toLowerCase();
      if (esistenti.has(k)) return false;
      esistenti.add(k); return true;
    });
    if (!nuove.length) return { aggiunti: 0, doppi: righe.length };
    var res = await db.from("contatti_instagram").insert(nuove).select();
    if (res.error) throw res.error;
    contatti = contatti.concat(res.data || []).sort(function (a, b) { return a.nome.localeCompare(b.nome, "it"); });
    filtroCat = nuove[0].categoria;
    renderContatti();
    return { aggiunti: nuove.length, doppi: righe.length - nuove.length };
  }

  function setupContatti() {
    var sel = $("ig-add-cat");
    Object.keys(CAT).forEach(function (k) {
      var o = el("option", null, CAT[k].one); o.value = k; sel.append(o);
    });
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
