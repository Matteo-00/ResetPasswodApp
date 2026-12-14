// Area riservata: sezioni separate (Home, Contatti, Iscrizioni)
// e riepilogo in Home con i numeri delle altre sezioni.
(function () {
  "use strict";
  var VIEWS = ["home", "contatti", "iscritti"];

  function show() {
    var v = location.hash.slice(1);
    if (v === "instagram" || v === "email") v = "contatti";
    if (VIEWS.indexOf(v) < 0) v = "home";
    document.querySelectorAll(".view").forEach(function (d) { d.hidden = d.dataset.view !== v; });
    document.querySelectorAll("#tabs a").forEach(function (a) {
      var on = a.dataset.tab === v;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", function () { show(); window.scrollTo(0, 0); });
  show();

  document.addEventListener("vg:summary", function (e) {
    var card = document.querySelector('.sc-card[data-sum="' + e.detail.key + '"] .sc-nums');
    if (!card) return;
    card.replaceChildren();
    e.detail.items.forEach(function (it) {
      var d = document.createElement("div");
      d.className = "sc-num " + (it[2] || "");
      var b = document.createElement("strong"); b.textContent = String(it[0]);
      var s = document.createElement("span"); s.textContent = it[1];
      d.append(b, s);
      card.append(d);
    });
  });
})();
