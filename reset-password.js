/* ============================================================
   VISIT GUBBIO — Reset Password Page
   Usa il client ufficiale Supabase JS (via CDN) e il normale
   flusso "password recovery" di Supabase Auth.
   Nessun token personalizzato, nessuna password temporanea,
   nessun salvataggio su database: solo Supabase Auth API.
   ============================================================ */

(() => {
  "use strict";

  // ------------------------------------------------------------
  // CONFIGURAZIONE — stessi valori usati in lib/main.dart
  // L'anon key è pubblica per design (protetta da RLS lato Supabase),
  // è la stessa già distribuita dentro l'app Flutter.
  // ------------------------------------------------------------
  const SUPABASE_URL = "https://kcoglivbakjyxszoruka.supabase.co";
  const SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtjb2dsaXZiYWtqeXhzem9ydWthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwNDA0NTcsImV4cCI6MjA4ODYxNjQ1N30.ICFTE2V6Y62BjT2gagazjLvyW8RZIZUji_D575hC5sY";

  // Stesso valore nell'app (password_check_service.dart) e su Supabase.
  const MIN_PASSWORD_LENGTH = 8;
  // Tempo massimo di attesa per la verifica del link di recovery
  const RECOVERY_TIMEOUT_MS = 4000;

  // Con i dati dei siti bloccati nel browser sessionStorage dà errore: senza,
  // la libreria tiene la sessione in memoria.
  function tabStorage() {
    try { return window.sessionStorage; } catch (err) { return undefined; }
  }

  const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      detectSessionInUrl: true,
      // Sessione solo di questa scheda e separata da /reports: chi è già
      // collegato lì non apre questa pagina senza il link dell'email, e
      // l'accesso non resta salvato nel browser.
      storage: tabStorage(),
      storageKey: "vg-reset",
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  // ------------------------------------------------------------
  // Elementi DOM
  // ------------------------------------------------------------
  const stateLoading = document.getElementById("state-loading");
  const stateForm = document.getElementById("state-form");
  const stateSuccess = document.getElementById("state-success");
  const stateInvalid = document.getElementById("state-invalid");

  const form = document.getElementById("reset-form");
  const passwordInput = document.getElementById("password");
  const passwordConfirmInput = document.getElementById("password-confirm");
  const errorPassword = document.getElementById("error-password");
  const errorPasswordConfirm = document.getElementById("error-password-confirm");
  const errorGeneral = document.getElementById("error-general");
  const mfaBlock = document.getElementById("mfa-block");
  const mfaCodeInput = document.getElementById("mfa-code");
  const errorMfa = document.getElementById("error-mfa");
  const submitBtn = document.getElementById("submit-btn");
  const submitLabel = document.getElementById("submit-label");

  function showState(state) {
    [stateLoading, stateForm, stateSuccess, stateInvalid].forEach((el) => {
      el.classList.toggle("hidden", el !== state);
    });
  }

  function clearFieldErrors() {
    errorPassword.textContent = "";
    errorPasswordConfirm.textContent = "";
    errorGeneral.textContent = "";
    errorMfa.textContent = "";
  }

  function setSubmitting(isSubmitting) {
    submitBtn.disabled = isSubmitting;
    submitLabel.textContent = isSubmitting ? "Attendere…" : "Cambia password";
  }

  // ------------------------------------------------------------
  // Mostra/nascondi password
  // ------------------------------------------------------------
  document.querySelectorAll(".toggle-visibility").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      const input = document.getElementById(targetId);
      if (!input) return;
      const nowVisible = input.type === "password";
      input.type = nowVisible ? "text" : "password";
      btn.textContent = nowVisible ? "Nascondi" : "Mostra";
    });
  });

  // ------------------------------------------------------------
  // Traduzione errori Supabase in messaggi utente (nessun dettaglio tecnico)
  // ------------------------------------------------------------
  function translateUpdateError(err) {
    const message = (err && err.message ? err.message : "").toLowerCase();

    if (message.includes("password") && message.includes("least")) {
      return `La password deve contenere almeno ${MIN_PASSWORD_LENGTH} caratteri.`;
    }
    if (message.includes("same") || message.includes("different")) {
      return "La nuova password deve essere diversa da quella attuale.";
    }
    if (message.includes("session") || message.includes("token") || message.includes("expired") || message.includes("jwt")) {
      return "La sessione di recupero non è più valida. Richiedi un nuovo link dall'app.";
    }
    if (message.includes("network") || message.includes("fetch")) {
      return "Errore di connessione. Verifica la rete e riprova.";
    }
    return "Non è stato possibile aggiornare la password. Riprova.";
  }

  // ------------------------------------------------------------
  // Validazione form
  // isLiveCheck = true → usata mentre l'utente digita, solo per
  // abilitare/disabilitare il bottone, senza mostrare errori invasivi
  // finché non prova a inviare.
  // ------------------------------------------------------------
  // L'app toglie gli spazi all'inizio e alla fine della password al login:
  // vanno tolti anche qui, altrimenti la password nuova non funzionerebbe.
  function newPassword() {
    return passwordInput.value.trim();
  }

  function isFormValid() {
    const password = newPassword();
    const confirm = passwordConfirmInput.value.trim();

    return (
      password.length >= MIN_PASSWORD_LENGTH &&
      confirm.length > 0 &&
      password === confirm
    );
  }

  function validateForm() {
    clearFieldErrors();
    let valid = true;

    const password = newPassword();
    const confirm = passwordConfirmInput.value.trim();

    if (!password) {
      errorPassword.textContent = "Inserisci la nuova password.";
      valid = false;
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      errorPassword.textContent = `La password deve contenere almeno ${MIN_PASSWORD_LENGTH} caratteri.`;
      valid = false;
    }

    if (!confirm) {
      errorPasswordConfirm.textContent = "Conferma la nuova password.";
      valid = false;
    } else if (valid && password !== confirm) {
      errorPasswordConfirm.textContent = "Le password non coincidono.";
      valid = false;
    }

    return valid;
  }

  // Il bottone si abilita solo quando entrambe le password sono
  // presenti, la nuova rispetta la lunghezza minima e coincidono.
  function updateSubmitState() {
    submitBtn.disabled = !isFormValid();
  }

  passwordInput.addEventListener("input", updateSubmitState);
  passwordConfirmInput.addEventListener("input", updateSubmitState);

  // ------------------------------------------------------------
  // Verifica in due passaggi (amministratori)
  // Supabase non lascia cambiare la password a chi ha attivato il codice
  // finché non lo inserisce. Ritorna l'id del codice da verificare, o null
  // se non serve.
  // ------------------------------------------------------------
  async function pendingMfaFactor() {
    const { data: aal } = await supabaseClient.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.currentLevel === "aal2") return null;
    const { data, error } = await supabaseClient.auth.mfa.listFactors();
    if (error) throw error;
    const factor = data.totp.find((f) => f.status === "verified");
    return factor ? factor.id : null;
  }

  function pageText(key, fallback) {
    return window.vgI18n ? window.vgI18n.t(key) : fallback;
  }

  // ------------------------------------------------------------
  // Password rubate (Have I Been Pwned)
  // La password non esce dal browser: si inviano solo i primi 5 caratteri
  // della sua impronta SHA-1. Se il servizio non risponde non si blocca nulla.
  // ------------------------------------------------------------
  async function isLeakedPassword(password) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 4000);
    try {
      const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
      const hash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      const res = await fetch("https://api.pwnedpasswords.com/range/" + hash.slice(0, 5), {
        signal: abort.signal,
        referrerPolicy: "no-referrer",
      });
      if (!res.ok) return false;
      const suffix = hash.slice(5) + ":";
      return (await res.text()).split("\n").some((line) => line.startsWith(suffix));
    } catch (err) {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!validateForm()) return;

    setSubmitting(true);

    try {
      if (await isLeakedPassword(newPassword())) {
        errorPassword.textContent = pageText(
          "errLeaked",
          "Questa password è in un elenco pubblico di password rubate su altri siti. Scegline un'altra."
        );
        setSubmitting(false);
        updateSubmitState();
        passwordInput.focus();
        return;
      }

      const factorId = await pendingMfaFactor();
      if (factorId) {
        mfaBlock.hidden = false;
        const code = mfaCodeInput.value.replace(/\s/g, "");
        const { error: mfaError } = code
          ? await supabaseClient.auth.mfa.challengeAndVerify({ factorId, code })
          : { error: null };
        if (!code || mfaError) {
          if (mfaError && !mfaError.status) throw mfaError;
          errorMfa.textContent = mfaError
            ? pageText("errMfa", "Codice non corretto: scrivi quello che vedi adesso nell'app.")
            : "";
          setSubmitting(false);
          updateSubmitState();
          mfaCodeInput.focus();
          return;
        }
      }

      const { error } = await supabaseClient.auth.updateUser({
        password: newPassword(),
      });

      if (error) throw error;

      // Chiude la sessione di recovery sul browser: l'utente rientrerà
      // dall'app con le proprie credenziali normali.
      await supabaseClient.auth.signOut();

      showState(stateSuccess);
    } catch (err) {
      errorGeneral.textContent = translateUpdateError(err);
      setSubmitting(false);
      updateSubmitState();
    }
  });

  // ------------------------------------------------------------
  // Verifica del link di recovery
  //
  // Supabase gestisce il recovery in due modi possibili a seconda
  // della configurazione del progetto:
  //  1) Flusso implicito: i token arrivano nell'hash dell'URL
  //     (#access_token=...&type=recovery). Il client li rileva da solo
  //     (detectSessionInUrl) ed emette l'evento 'PASSWORD_RECOVERY'.
  //  2) Flusso PKCE: l'URL contiene ?code=... e va scambiato con una
  //     sessione tramite exchangeCodeForSession.
  // In entrambi i casi, se il link è scaduto o non valido, Supabase
  // aggiunge parametri di errore (error, error_code, error_description)
  // che intercettiamo per mostrare subito lo stato "link non valido".
  // ------------------------------------------------------------

  function hasUrlError() {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    return hash.get("error") || query.get("error");
  }

  let resolved = false;

  function resolveOnce(hasValidRecoverySession) {
    if (resolved) return;
    resolved = true;
    showState(hasValidRecoverySession ? stateForm : stateInvalid);
    if (hasValidRecoverySession) {
      // Fuori dal callback di onAuthStateChange, che altrimenti si blocca.
      // Se fallisce si ricontrolla comunque al momento dell'invio.
      setTimeout(() => {
        pendingMfaFactor()
          .then((factorId) => { mfaBlock.hidden = !factorId; })
          .catch(() => {});
      }, 0);
    }
  }

  async function initRecoveryCheck() {
    if (hasUrlError()) {
      resolveOnce(false);
      return;
    }

    try {
      // Flusso implicito: i token arrivano nell'hash dell'URL
      // (#access_token=...&type=recovery). Il client li rileva da solo
      // grazie a detectSessionInUrl ed emette l'evento 'PASSWORD_RECOVERY'.
      supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY" && session) {
          resolveOnce(true);
        }
      });

      // Se detectSessionInUrl ha già processato l'hash prima che il listener
      // fosse registrato, la sessione risulta già presente.
      const { data } = await supabaseClient.auth.getSession();

      if (data && data.session) {
        resolveOnce(true);
        // Ripulisce l'hash con i token dall'URL per sicurezza.
        window.history.replaceState({}, document.title, window.location.pathname);
        return;
      }

      setTimeout(() => {
        resolveOnce(false);
      }, RECOVERY_TIMEOUT_MS);
    } catch (err) {
      resolveOnce(false);
    }
  }

  initRecoveryCheck();
})();
