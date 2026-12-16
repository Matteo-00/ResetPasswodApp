// Contatore visite anonimo: salva solo pagina e lingua del browser.
// Niente cookie, niente IP, niente identificativi. I numeri si vedono in /reports.
(function () {
  "use strict";
  try {
    var h = location.hostname;
    if (h !== "visitgubbio.eu" && h !== "www.visitgubbio.eu") return; // non conta prove in locale
    if (navigator.webdriver || /bot|crawl|spider|slurp|preview|lighthouse/i.test(navigator.userAgent)) return;
    var path = location.pathname.replace(/\/+$/, "/");
    var pagine = {
      "/": "home", "/index.html": "home",
      "/sponsor.html": "sponsor", "/chi-siamo.html": "chi-siamo",
      "/privacy-policy.html": "privacy", "/terms.html": "termini"
    };
    var pagina = pagine[path];
    if (!pagina) return;
    var lingua = (navigator.language || "").slice(0, 2).toLowerCase();
    fetch("https://kcoglivbakjyxszoruka.supabase.co/rest/v1/rpc/registra_visita", {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        apikey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtjb2dsaXZiYWtqeXhzem9ydWthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwNDA0NTcsImV4cCI6MjA4ODYxNjQ1N30.ICFTE2V6Y62BjT2gagazjLvyW8RZIZUji_D575hC5sY"
      },
      body: JSON.stringify({ p_pagina: pagina, p_lingua: lingua || null })
    }).catch(function () {});
  } catch (e) {}
})();
