// ============================================================
// VISIT GUBBIO — /reports: "Iscrizioni e rinnovi" (solo admin)
// Anagrafica delle attività che pagano la quota annuale (tabella
// iscritti) e storico dei pagamenti (pagamenti_iscritti). Ogni pagamento
// vale un anno dal giorno in cui è fatto: poi l'iscritto è "scaduto".
// Parte con l'evento "vg:admin" lanciato da reports.js.
// ============================================================

(function () {
  var db = null;
  var toast = function () {};
  var $ = function (id) { return document.getElementById(id); };
  var euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
  var GIORNI_AVVISO = 30; // "in scadenza" negli ultimi 30 giorni

  var CAT = {
    ristorante: "Ristorante", bar: "Bar", streetfood: "Street food", hotel: "Hotel",
    bnb: "B&B", agriturismo: "Agriturismo", negozio: "Bottega", sport: "Sport", altro: "Altro"
  };
  var STATI = [
    { key: null, label: "Tutti", cls: "s-all" },
    { key: "attivo", label: "Attivi", cls: "s-ok" },
    { key: "in_scadenza", label: "In scadenza (30 gg)", cls: "s-wait7" },
    { key: "scaduto", label: "Scaduti · da rinnovare", cls: "s-wait15" },
    { key: "mai", label: "Mai pagato", cls: "s-todo" }
  ];

  var iscritti = [];
  var pagamenti = {};   // iscritto_id -> [pagamenti, dal più recente]
  var filtroStato = null;
  var editing = null;   // iscritto in modifica (null = nuovo)
  var paying = null;    // iscritto per cui si registra un pagamento
  var aperti = new Set(); // schede con lo storico aperto

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ------------------------------------------------------------ date
  function oggiISO() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function piuUnAnno(iso) {
    var p = iso.split("-").map(Number);
    var d = new Date(p[0] + 1, p[1] - 1, p[2]);
    if (d.getMonth() !== p[1] - 1) d = new Date(p[0] + 1, p[1], 0); // 29 febbraio -> 28
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function fmt(iso) {
    if (!iso) return "";
    var p = iso.slice(0, 10).split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }
  function giorniA(iso) {
    var p = iso.split("-").map(Number);
    var t = new Date(p[0], p[1] - 1, p[2]);
    var o = new Date(); o.setHours(0, 0, 0, 0);
    return Math.round((t - o) / 86400000);
  }

  // ------------------------------------------------------------ stato
  function ultimo(r) { var l = pagamenti[r.id]; return l && l.length ? l[0] : null; }
  function scadenza(r) {
    var l = pagamenti[r.id] || [];
    return l.reduce(function (m, p) { return !m || p.scadenza > m ? p.scadenza : m; }, null);
  }
  function statoDi(r) {
    var s = scadenza(r);
    if (!s) return "mai";
    var g = giorniA(s);
    if (g < 0) return "scaduto";
    if (g <= GIORNI_AVVISO) return "in_scadenza";
    return "attivo";
  }
  var LABEL = { attivo: "Attivo", in_scadenza: "In scadenza", scaduto: "Scaduto · da rinnovare", mai: "Mai pagato" };
  var CLS = { attivo: "s-ok", in_scadenza: "s-wait7", scaduto: "s-wait15", mai: "s-todo" };

  // ------------------------------------------------------------ dati
  async function load() {
    var a = await db.from("iscritti").select("*").order("denominazione");
    if (a.error) {
      var msg = /iscritti/.test(a.error.message || "")
        ? "Manca la tabella degli iscritti: esegui supabase_iscritti.sql su Supabase."
        : "Impossibile leggere gli iscritti: " + a.error.message;
      $("is-list").replaceChildren(el("li", "form-error", msg));
      return;
    }
    var b = await db.from("pagamenti_iscritti").select("*").order("data_pagamento", { ascending: false }).order("created_at", { ascending: false });
    if (b.error) { toast("Errore pagamenti: " + b.error.message, true); return; }
    iscritti = a.data || [];
    pagamenti = {};
    (b.data || []).forEach(function (p) { (pagamenti[p.iscritto_id] = pagamenti[p.iscritto_id] || []).push(p); });
    render();
  }

  // ------------------------------------------------------------ vista
  function render() {
    // Incassi
    var anno = String(new Date().getFullYear());
    var tot = 0, totAnno = 0, nAnno = 0;
    Object.keys(pagamenti).forEach(function (k) {
      pagamenti[k].forEach(function (p) {
        var v = Number(p.importo) || 0; tot += v;
        if (p.data_pagamento.slice(0, 4) === anno) { totAnno += v; nAnno++; }
      });
    });
    var money = $("is-money");
    money.replaceChildren();
    [["Incassato nel " + anno, euro.format(totAnno), nAnno + (nAnno === 1 ? " pagamento" : " pagamenti")],
     ["Incassato in totale", euro.format(tot), iscritti.length + (iscritti.length === 1 ? " iscritto" : " iscritti") + " in anagrafica"]].forEach(function (m) {
      var d = el("div", "is-money-tile");
      d.append(el("span", null, m[0]), el("strong", null, m[1]), el("small", null, m[2]));
      money.append(d);
    });

    (function () {
      var n = function (k) { return iscritti.filter(function (r) { return statoDi(r) === k; }).length; };
      document.dispatchEvent(new CustomEvent("vg:summary", { detail: { key: "iscritti", items: [
        [n("attivo"), "Attivi", "s-ok"], [n("in_scadenza"), "In scadenza", "s-wait7"],
        [n("scaduto"), "Da rinnovare", "s-wait15"], [euro.format(totAnno), "Incassato nel " + anno, "s-all"]] } }));
    })();

    // Contatori per stato (si toccano per filtrare)
    var box = $("is-stati");
    box.replaceChildren();
    STATI.forEach(function (s) {
      var n = s.key ? iscritti.filter(function (r) { return statoDi(r) === s.key; }).length : iscritti.length;
      var b = el("button", "stat " + s.cls + (filtroStato === s.key ? " active" : ""));
      b.type = "button";
      b.append(el("strong", null, String(n)), el("span", null, s.label));
      b.addEventListener("click", function () { filtroStato = s.key; render(); });
      box.append(b);
    });

    // Filtri
    var q = $("is-search").value.trim().toLowerCase();
    var qq = q.replace(/\s+/g, "");
    var cat = $("is-cat").value;
    var list = iscritti.filter(function (r) {
      if (filtroStato && statoDi(r) !== filtroStato) return false;
      if (cat && r.categoria !== cat) return false;
      if (!q) return true;
      var hay = [r.denominazione, r.nome, r.cognome, (r.nome || "") + " " + (r.cognome || ""),
        (r.cognome || "") + " " + (r.nome || ""), r.email, r.pec, r.sede, r.sito_social].join(" ").toLowerCase();
      var nums = [r.piva_cf, r.telefono, r.sdi, r.codice_sanitario].join(" ").toLowerCase().replace(/\s+/g, "");
      return hay.indexOf(q) >= 0 || (qq && nums.indexOf(qq) >= 0);
    });
    var sort = $("is-sort").value;
    list.sort(function (a, b) {
      if (sort === "nome") return a.denominazione.localeCompare(b.denominazione, "it");
      if (sort === "recenti") {
        var pa = ultimo(a), pb = ultimo(b);
        return (pb ? pb.data_pagamento : "") .localeCompare(pa ? pa.data_pagamento : "");
      }
      // scadenza: prima scaduti e in scadenza, poi attivi, infine mai pagato
      var sa = scadenza(a), sb = scadenza(b);
      if (!sa && !sb) return a.denominazione.localeCompare(b.denominazione, "it");
      if (!sa) return 1; if (!sb) return -1;
      return sa.localeCompare(sb);
    });

    $("is-count").textContent = list.length === iscritti.length
      ? iscritti.length + " iscritti"
      : list.length + " di " + iscritti.length + " iscritti";
    var ul = $("is-list");
    ul.replaceChildren();
    list.forEach(function (r) { ul.append(card(r)); });
    $("is-empty").hidden = list.length > 0 || iscritti.length === 0;
    if (!iscritti.length) ul.append(el("li", "empty", "Ancora nessun iscritto: tocca “+ Nuovo iscritto” per aggiungere il primo."));
  }

  function riga(label, value, href) {
    if (!value) return null;
    var p = el("p", "is-row");
    p.append(el("span", "is-k", label));
    if (href) {
      var a = el("a", null, value); a.href = href;
      if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener"; }
      p.append(a);
    } else p.append(el("span", "is-v", value));
    return p;
  }

  function linkSito(v) {
    var s = String(v || "").trim();
    if (!s) return null;
    if (/^@/.test(s)) return "https://instagram.com/" + encodeURIComponent(s.slice(1));
    if (/^https?:\/\//i.test(s)) return s;
    if (/\./.test(s)) return "https://" + s;
    return null;
  }

  function card(r) {
    var st = statoDi(r);
    var sc = scadenza(r);
    var li = el("li", "card is-card");

    var top = el("div", "ig-top");
    var t = el("div", "card-title");
    t.append(el("h3", null, r.denominazione));
    var chi = [r.nome, r.cognome].filter(Boolean).join(" ");
    var tags = el("div", "tags");
    tags.append(el("span", "type-tag", CAT[r.categoria] || r.categoria));
    if (chi) tags.append(el("span", "is-person", chi));
    t.append(tags);
    var right = el("div", "is-state");
    right.append(el("span", "state-tag " + CLS[st], LABEL[st]));
    if (sc) {
      var g = giorniA(sc);
      right.append(el("small", null, g < 0 ? "scaduto il " + fmt(sc) : "scade il " + fmt(sc) + (g <= GIORNI_AVVISO ? " (tra " + g + " gg)" : "")));
    }
    top.append(t, right);
    li.append(top);

    var info = el("div", "is-info");
    [riga("P.IVA / CF", r.piva_cf),
     riga("Email", r.email, r.email ? "mailto:" + r.email : null),
     riga("Telefono", r.telefono, r.telefono ? "tel:" + r.telefono.replace(/\s+/g, "") : null),
     riga("Sede", r.sede),
     riga("PEC", r.pec, r.pec ? "mailto:" + r.pec : null),
     riga("SDI", r.sdi),
     riga("Cod. sanitario", r.codice_sanitario),
     riga("Sito / social", r.sito_social, linkSito(r.sito_social)),
     riga("Note", r.note)].forEach(function (x) { if (x) info.append(x); });
    li.append(info);

    var last = ultimo(r);
    if (last) li.append(el("p", "card-meta is-last", "Ultimo pagamento: " + euro.format(Number(last.importo)) + " il " + fmt(last.data_pagamento) + " (" + last.tipo + ")"));

    var actions = el("div", "actions is-actions");
    var pay = el("button", "btn small primary", st === "mai" ? "Iscrivi" : "Rinnova");
    pay.type = "button";
    pay.addEventListener("click", function () { apriPagamento(r); });
    var edit = el("button", "btn small", "Modifica");
    edit.type = "button";
    edit.addEventListener("click", function () { apriScheda(r); });
    actions.append(pay, edit);
    var lista = pagamenti[r.id] || [];
    if (lista.length) {
      var hist = el("button", "btn small ghost", (aperti.has(r.id) ? "Nascondi" : "Storico") + " pagamenti (" + lista.length + ")");
      hist.type = "button";
      hist.addEventListener("click", function () {
        if (aperti.has(r.id)) aperti.delete(r.id); else aperti.add(r.id);
        render();
      });
      actions.append(hist);
    }
    var del = el("button", "btn small ghost is-del", "Elimina");
    del.type = "button";
    del.addEventListener("click", function () { elimina(r); });
    actions.append(del);
    li.append(actions);

    if (aperti.has(r.id) && lista.length) {
      var tb = el("table", "is-hist");
      var h = el("tr");
      ["Data", "Tipo", "Importo", "Valido fino al", "Note", ""].forEach(function (x) { h.append(el("th", null, x)); });
      tb.append(h);
      lista.forEach(function (p) {
        var tr = el("tr");
        tr.append(el("td", null, fmt(p.data_pagamento)), el("td", null, p.tipo),
          el("td", "num", euro.format(Number(p.importo))), el("td", null, fmt(p.scadenza)), el("td", null, p.note || ""));
        var td = el("td");
        var x = el("button", "btn small ghost", "Elimina");
        x.type = "button";
        x.addEventListener("click", function () { eliminaPagamento(p); });
        td.append(x); tr.append(td);
        tb.append(tr);
      });
      var wrap = el("div", "is-hist-wrap"); wrap.append(tb);
      li.append(wrap);
    }
    return li;
  }

  // ------------------------------------------------------------ scheda (nuovo / modifica)
  var CAMPI = ["denominazione", "categoria", "nome", "cognome", "piva_cf", "email", "telefono",
    "sede", "pec", "sdi", "codice_sanitario", "sito_social", "note"];

  function apriScheda(r) {
    editing = r || null;
    var f = $("is-form");
    CAMPI.forEach(function (k) { f.elements[k].value = r ? (r[k] || "") : (k === "categoria" ? "ristorante" : ""); });
    $("is-modal-title").textContent = r ? "Modifica " + r.denominazione : "Nuovo iscritto";
    $("is-form-error").hidden = true;
    $("is-modal").hidden = false;
    f.elements.denominazione.focus();
  }

  function avvisi(v) {
    var out = [];
    var pc = (v.piva_cf || "").replace(/\s+/g, "");
    if (pc && !/^\d{11}$/.test(pc) && !/^[A-Za-z0-9]{16}$/.test(pc)) out.push("P.IVA (11 cifre) o codice fiscale (16 caratteri) sembra incompleto");
    if (v.sdi && !/^[A-Za-z0-9]{7}$/.test(v.sdi)) out.push("il codice SDI deve avere 7 caratteri");
    return out;
  }

  async function salvaScheda(e) {
    e.preventDefault();
    var f = $("is-form");
    var v = {};
    CAMPI.forEach(function (k) { var x = f.elements[k].value.trim(); v[k] = x || null; });
    if (!v.denominazione) return;
    if (v.piva_cf) v.piva_cf = v.piva_cf.replace(/\s+/g, "").toUpperCase();
    if (v.sdi) v.sdi = v.sdi.toUpperCase();
    v.categoria = v.categoria || "altro";
    var w = avvisi(v);
    if (w.length && !confirm("Attenzione: " + w.join("; ") + ".\n\nSalvo comunque?")) return;
    $("is-save").disabled = true;
    var res = editing
      ? await db.from("iscritti").update(v).eq("id", editing.id).select().single()
      : await db.from("iscritti").insert(v).select().single();
    $("is-save").disabled = false;
    if (res.error) {
      var er = $("is-form-error"); er.textContent = "Errore: " + res.error.message; er.hidden = false;
      return;
    }
    if (editing) Object.assign(editing, res.data); else iscritti.push(res.data);
    iscritti.sort(function (a, b) { return a.denominazione.localeCompare(b.denominazione, "it"); });
    $("is-modal").hidden = true;
    toast(editing ? "Modifiche salvate" : v.denominazione + " aggiunto: ora tocca “Iscrivi” quando paga");
    render();
  }

  async function elimina(r) {
    var n = (pagamenti[r.id] || []).length;
    if (!confirm("Eliminare " + r.denominazione + (n ? " e i suoi " + n + " pagamenti" : "") + "? Non si può annullare.")) return;
    var res = await db.from("iscritti").delete().eq("id", r.id);
    if (res.error) { toast("Errore: " + res.error.message, true); return; }
    iscritti = iscritti.filter(function (x) { return x.id !== r.id; });
    delete pagamenti[r.id];
    render();
  }

  // ------------------------------------------------------------ pagamenti
  function apriPagamento(r) {
    paying = r;
    var primo = !(pagamenti[r.id] || []).length;
    var f = $("is-pay-form");
    f.reset();
    f.elements.data_pagamento.value = oggiISO();
    var last = ultimo(r);
    if (last) f.elements.importo.value = Number(last.importo);
    $("is-pay-title").textContent = (primo ? "Iscrizione · " : "Rinnovo · ") + r.denominazione;
    aggiornaInfoPagamento();
    $("is-pay").hidden = false;
    f.elements.importo.focus();
  }

  function aggiornaInfoPagamento() {
    var d = $("is-pay-form").elements.data_pagamento.value;
    $("is-pay-info").textContent = d ? "La quota sarà valida fino al " + fmt(piuUnAnno(d)) + "." : "";
  }

  async function salvaPagamento(e) {
    e.preventDefault();
    var f = $("is-pay-form");
    var importo = Number(String(f.elements.importo.value).replace(",", "."));
    var data = f.elements.data_pagamento.value;
    if (!(importo >= 0) || !data) return;
    var r = paying;
    var row = {
      iscritto_id: r.id,
      tipo: (pagamenti[r.id] || []).length ? "rinnovo" : "iscrizione",
      data_pagamento: data,
      importo: importo,
      scadenza: piuUnAnno(data),
      note: f.elements.note.value.trim() || null
    };
    $("is-pay-save").disabled = true;
    var res = await db.from("pagamenti_iscritti").insert(row).select().single();
    $("is-pay-save").disabled = false;
    if (res.error) { toast("Errore: " + res.error.message, true); return; }
    (pagamenti[r.id] = pagamenti[r.id] || []).push(res.data);
    pagamenti[r.id].sort(function (a, b) { return b.data_pagamento.localeCompare(a.data_pagamento); });
    $("is-pay").hidden = true;
    toast((row.tipo === "iscrizione" ? "Iscrizione" : "Rinnovo") + " registrato: " + euro.format(importo) + ", valido fino al " + fmt(row.scadenza));
    render();
  }

  async function eliminaPagamento(p) {
    if (!confirm("Eliminare il pagamento di " + euro.format(Number(p.importo)) + " del " + fmt(p.data_pagamento) + "?")) return;
    var res = await db.from("pagamenti_iscritti").delete().eq("id", p.id);
    if (res.error) { toast("Errore: " + res.error.message, true); return; }
    pagamenti[p.iscritto_id] = (pagamenti[p.iscritto_id] || []).filter(function (x) { return x.id !== p.id; });
    render();
  }

  // ------------------------------------------------------------ export CSV (si apre con Excel)
  function esporta() {
    var cols = [["Denominazione", "denominazione"], ["Categoria", function (r) { return CAT[r.categoria] || r.categoria; }],
      ["Nome", "nome"], ["Cognome", "cognome"], ["P.IVA / CF", "piva_cf"], ["Email", "email"], ["Telefono", "telefono"],
      ["Sede", "sede"], ["PEC", "pec"], ["SDI", "sdi"], ["Codice sanitario", "codice_sanitario"], ["Sito / social", "sito_social"],
      ["Stato", function (r) { return LABEL[statoDi(r)]; }], ["Scadenza", function (r) { return fmt(scadenza(r)); }],
      ["Ultimo pagamento", function (r) { var p = ultimo(r); return p ? fmt(p.data_pagamento) : ""; }],
      ["Ultimo importo (€)", function (r) { var p = ultimo(r); return p ? String(p.importo).replace(".", ",") : ""; }],
      ["Totale pagato (€)", function (r) { return String((pagamenti[r.id] || []).reduce(function (s, p) { return s + Number(p.importo); }, 0).toFixed(2)).replace(".", ","); }],
      ["Note", "note"]];
    var cell = function (v) { v = v == null ? "" : String(v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [cols.map(function (c) { return c[0]; }).join(";")];
    iscritti.forEach(function (r) {
      lines.push(cols.map(function (c) { return cell(typeof c[1] === "function" ? c[1](r) : r[c[1]]); }).join(";"));
    });
    var blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "iscritti_visitgubbio_" + oggiISO() + ".csv";
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  // ------------------------------------------------------------ avvio
  function setup() {
    var selF = $("is-cat"), selForm = $("is-form").elements.categoria;
    var all = el("option", null, "Tutte le categorie"); all.value = ""; selF.append(all);
    Object.keys(CAT).forEach(function (k) {
      var o = el("option", null, CAT[k]); o.value = k; selF.append(o);
      var o2 = el("option", null, CAT[k]); o2.value = k; selForm.append(o2);
    });
    $("is-search").addEventListener("input", render);
    selF.addEventListener("change", render);
    $("is-sort").addEventListener("change", render);
    $("is-new").addEventListener("click", function () { apriScheda(null); });
    $("is-export").addEventListener("click", esporta);
    $("is-form").addEventListener("submit", salvaScheda);
    $("is-pay-form").addEventListener("submit", salvaPagamento);
    $("is-pay-form").elements.data_pagamento.addEventListener("input", aggiornaInfoPagamento);
    $("is-modal-close").addEventListener("click", function () { $("is-modal").hidden = true; });
    $("is-pay-close").addEventListener("click", function () { $("is-pay").hidden = true; });
    ["is-modal", "is-pay"].forEach(function (id) {
      $(id).addEventListener("click", function (e) { if (e.target.id === id) $(id).hidden = true; });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { $("is-modal").hidden = true; $("is-pay").hidden = true; }
    });
  }

  document.addEventListener("vg:admin", function (e) {
    db = e.detail.db;
    toast = e.detail.toast;
    if (!setup.done) { setup(); setup.done = true; }
    load();
  });
})();
