// Écran de chargement
(() => {
  const preloader = document.getElementById("preloader");
  if (!preloader) return;

  let hidden = false;
  const hidePreloader = () => {
    if (hidden) return;
    hidden = true;
    preloader.classList.add("is-done");
    setTimeout(() => preloader.remove(), 500);
  };

  window.addEventListener("load", () => {
    setTimeout(hidePreloader, 3000);
  });

  // Sécurité : jamais bloqué même si une image traîne
  setTimeout(hidePreloader, 2600);
})();

// 1. Gestion du mini-quiz
const quizItems = document.querySelectorAll(".quiz-item");
const quizSummary = document.getElementById("quizSummary");
const answeredQuestions = new Set();

quizItems.forEach((item, index) => {
  const buttons = item.querySelectorAll(".quiz-btn");
  const feedback = item.querySelector(".quiz-feedback");

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      feedback.textContent = "→ " + btn.dataset.reply;

      answeredQuestions.add(index);
      if (quizSummary) {
        if (answeredQuestions.size === quizItems.length) {
          quizSummary.textContent = `Score final (${quizItems.length}/${quizItems.length}) : t’as gagné le droit de manger le reste des cookies.`;
        } else {
          quizSummary.textContent = `${answeredQuestions.size} / ${quizItems.length} réponses`;
        }
      }
    });
  });
});


// 2. Gestion des coupons (persistée via localStorage)
const COUPONS_STORAGE_KEY = "yuli_birthday_used_coupons_v1";

function getCouponId(coupon, fallbackIndex) {
  const tag = coupon.querySelector(".coupon-tag")?.textContent.trim();
  return tag || `coupon-${fallbackIndex}`;
}

function loadUsedCoupons() {
  try {
    const raw = localStorage.getItem(COUPONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsedCoupons(ids) {
  try {
    localStorage.setItem(COUPONS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore si le stockage est bloqué (ex. navigation privée stricte)
  }
}

function markCouponAsUsed(coupon) {
  const button = coupon.querySelector(".coupon-btn");
  coupon.classList.add("used");
  if (button) button.textContent = "Bon activé ✓";
}

function useCoupon(button) {
  const coupon = button.closest(".coupon");
  if (!coupon || coupon.classList.contains("used")) return;

  const coupons = Array.from(document.querySelectorAll(".coupon"));
  const index = coupons.indexOf(coupon);
  const id = getCouponId(coupon, index);

  markCouponAsUsed(coupon);

  const used = new Set(loadUsedCoupons());
  used.add(id);
  saveUsedCoupons(Array.from(used));
}

document.addEventListener("DOMContentLoaded", () => {
  const used = new Set(loadUsedCoupons());
  document.querySelectorAll(".coupon").forEach((coupon, index) => {
    const id = getCouponId(coupon, index);
    if (used.has(id)) {
      markCouponAsUsed(coupon);
    }
  });
});

// SUTOM (multi-mots, longueurs variables + vérif dictionnaire FR)
(() => {
  const WORDS = ["COOKIE", "ATCHOUM", "DINDE", "HIPPO", "BIZZNESS"]; // Mots sans accent
  const DICT_URL = "data/fr-words.json"; // ou "data/fr-words.txt"
  const MAX_ROWS = 6;
  const SENTINEL = "·"; // Garde l'input non vide pour que Backspace marche sur iOS
  const ROWS_LAYOUT = [
    ["A", "Z", "E", "R", "T", "Y", "U", "I", "O", "P"],
    ["Q", "S", "D", "F", "G", "H", "J", "K", "L", "M"],
    ["ENTRER", "W", "X", "C", "V", "B", "N", "EFF"]
  ];

  const gridEl = document.getElementById("sutom-grid");
  const kbEl = document.getElementById("sutom-keyboard");
  const msgEl = document.getElementById("sutom-message");
  const resetBtn = document.getElementById("sutom-reset");
  const formEl = document.getElementById("sutom-form");
  const mobileInput = document.getElementById("sutom-mobile-input");
  if (!gridEl || !kbEl || !msgEl || !resetBtn) return;

  function normalizeWord(word) {
    return String(word || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z]/g, "");
  }

  let dictionary = new Set(WORDS.map(normalizeWord));
  let dictReady = false;
  let dictLoading = false;

  let wordIndex = 0;
  let target = WORDS[wordIndex];
  let firstLetter = target[0];
  let guesses = [];
  let current = firstLetter;
  let gameOver = false;
  const keyState = {};

  resetBtn.hidden = true;

  async function loadDictionary() {
    if (dictLoading) return;
    dictLoading = true;
    try {
      const res = await fetch(DICT_URL, { cache: "force-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);

      const rawText = await res.text();
      let list = [];

      if (DICT_URL.endsWith(".json")) {
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed)) list = parsed;
      } else {
        list = rawText.split(/\r?\n/);
      }

      const nextSet = new Set(WORDS.map(normalizeWord));
      for (const item of list) {
        const clean = normalizeWord(item);
        if (clean.length >= 2) nextSet.add(clean);
      }

      dictionary = nextSet;
      dictReady = true;
    } catch {
      // Secours : si le fichier est absent/inaccessible, on ne bloque pas la partie
      dictReady = false;
    } finally {
      dictLoading = false;
    }
  }

  function getCellSize(len) {
    const isNarrow = window.innerWidth <= 420;
    const containerWidth = gridEl.parentElement ? gridEl.parentElement.clientWidth - 36 : 340;
    const maxRowWidth = Math.min(containerWidth, isNarrow ? 340 : 540);
    const gap = 6;
    const computed = Math.floor((maxRowWidth - gap * (len - 1)) / len);
    return Math.max(28, Math.min(isNarrow ? 36 : 44, computed));
  }

  function resetMobileInput() {
    if (!mobileInput) return;
    mobileInput.value = SENTINEL;
  }

  function resetKeyStates() {
    Object.keys(keyState).forEach((k) => delete keyState[k]);
  }

  function loadWord(nextIndex) {
    wordIndex = nextIndex % WORDS.length;
    target = WORDS[wordIndex];
    firstLetter = target[0];
    guesses = [];
    current = firstLetter;
    gameOver = false;
    resetKeyStates();
    msgEl.textContent = `Mot ${wordIndex + 1}/${WORDS.length} (${target.length} lettres)`;
    resetBtn.hidden = true;
    resetMobileInput();
    renderGrid();
    renderKeyboard();
  }

  function renderGrid() {
    gridEl.innerHTML = "";
    const cellSize = getCellSize(target.length);

    for (let r = 0; r < MAX_ROWS; r++) {
      const row = document.createElement("div");
      row.className = "sutom-row";
      row.style.gridTemplateColumns = `repeat(${target.length}, ${cellSize}px)`;

      const guess = guesses[r];
      const evals = guess ? evaluateGuess(guess) : null;

      for (let c = 0; c < target.length; c++) {
        const cell = document.createElement("div");
        cell.className = "sutom-cell";
        cell.style.width = `${cellSize}px`;
        cell.style.height = `${cellSize}px`;
        cell.style.fontSize = `${Math.max(0.85, cellSize * 0.028)}rem`;

        if (guess) {
          cell.textContent = guess[c];
          cell.classList.add(evals[c]);
        } else if (r === guesses.length && !gameOver) {
          cell.textContent = current[c] || (c === 0 ? firstLetter : "");
          if (c === 0) cell.classList.add("locked");
        } else if (c === 0) {
          cell.textContent = firstLetter;
          cell.classList.add("locked");
        }
        row.appendChild(cell);
      }
      gridEl.appendChild(row);
    }
  }

  function evaluateGuess(guess) {
    const res = Array(target.length).fill("absent");
    const pool = target.split("");

    for (let i = 0; i < target.length; i++) {
      if (guess[i] === target[i]) {
        res[i] = "correct";
        pool[i] = null;
      }
    }
    for (let i = 0; i < target.length; i++) {
      if (res[i] === "correct") continue;
      const idx = pool.indexOf(guess[i]);
      if (idx !== -1) {
        res[i] = "present";
        pool[idx] = null;
      }
    }
    return res;
  }

  function updateKeyStates(guess, evals) {
    const rank = { absent: 1, present: 2, correct: 3 };
    guess.split("").forEach((ch, i) => {
      const next = evals[i];
      if (!keyState[ch] || rank[next] > rank[keyState[ch]]) {
        keyState[ch] = next;
      }
    });
  }

  function renderKeyboard() {
    kbEl.innerHTML = "";
    ROWS_LAYOUT.forEach((rowKeys) => {
      const row = document.createElement("div");
      row.className = "sutom-key-row";
      rowKeys.forEach((label) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sutom-key";
        if (label === "ENTRER" || label === "EFF") btn.classList.add("wide");
        if (keyState[label]) btn.classList.add(keyState[label]);
        btn.textContent = label === "EFF" ? "⌫" : label;
        btn.addEventListener("click", () => handleInput(label));
        row.appendChild(btn);
      });
      kbEl.appendChild(row);
    });
  }

  function handleInput(key) {
    if (gameOver) return;
    msgEl.textContent = "";

    if (key === "EFF" || key === "Backspace") {
      if (current.length > 1) {
        current = current.slice(0, -1);
        renderGrid();
      }
      return;
    }

    if (key === "ENTRER" || key === "Enter") {
      if (current.length !== target.length) {
        msgEl.textContent = `Il faut ${target.length} lettres.`;
        return;
      }
      if (dictLoading) {
        msgEl.textContent = "Chargement du dictionnaire...";
        return;
      }
      if (dictReady && !dictionary.has(current)) {
        msgEl.textContent = "Mot absent du dictionnaire français.";
        return;
      }

      const evals = evaluateGuess(current);
      guesses.push(current);
      updateKeyStates(current, evals);

      if (current === target) {
        const hasNext = wordIndex + 1 < WORDS.length;
        msgEl.textContent = hasNext
          ? "Bien joué ! Prêt pour le mot suivant ?"
          : "Bravo, tu as trouvé tous les mots !";
        resetBtn.textContent = hasNext ? "Mot suivant" : "Rejouer";
        gameOver = true;
      } else if (guesses.length >= MAX_ROWS) {
        msgEl.textContent = `Raté, le mot était ${target}.`;
        resetBtn.textContent = "Réessayer";
        gameOver = true;
      }
      current = gameOver ? "" : firstLetter;
      if (gameOver) {
        if (mobileInput) mobileInput.blur();
        resetBtn.hidden = false;
      }
      renderGrid();
      renderKeyboard();
      return;
    }

    if (/^[A-Z]$/.test(key) && current.length < target.length) {
      current += key;
      renderGrid();
    }
  }

  gridEl.addEventListener("click", () => {
    if (!gameOver && mobileInput) {
      resetMobileInput();
      mobileInput.focus();
    }
  });

  formEl?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!gameOver) handleInput("Enter");
    resetMobileInput();
  });

  if (mobileInput) {
    let isComposing = false;
    resetMobileInput();

    mobileInput.addEventListener("compositionstart", () => {
      isComposing = true;
    });

    mobileInput.addEventListener("compositionend", (e) => {
      isComposing = false;
      const cleaned = (e.target.value || "").split(SENTINEL).join("");
      const letters = cleaned.toUpperCase().replace(/[^A-Z]/g, "");
      for (const ch of letters) handleInput(ch);
      resetMobileInput();
    });

    mobileInput.addEventListener("beforeinput", (e) => {
      if (gameOver) return;
      if (e.inputType === "deleteContentBackward") {
        e.preventDefault();
        handleInput("Backspace");
        resetMobileInput();
      } else if (e.inputType === "insertLineBreak") {
        e.preventDefault();
        handleInput("Enter");
        resetMobileInput();
      }
    });

    mobileInput.addEventListener("input", (e) => {
      if (gameOver || isComposing) return;
      const raw = e.target.value || "";

      if (!raw.includes(SENTINEL) && raw.length === 0) {
        handleInput("Backspace");
        resetMobileInput();
        return;
      }

      const cleaned = raw.split(SENTINEL).join("");
      if (cleaned.includes("\n") || cleaned.includes("\r")) {
        handleInput("Enter");
        resetMobileInput();
        return;
      }

      const letters = cleaned.toUpperCase().replace(/[^A-Z]/g, "");
      for (const ch of letters) handleInput(ch);
      resetMobileInput();
    });
  }

  document.addEventListener("keydown", (e) => {
    const k = e.key.toUpperCase();
    if (e.target === mobileInput) {
      if (k === "ENTER") {
        e.preventDefault();
        handleInput("Enter");
        resetMobileInput();
      } else if (k === "BACKSPACE") {
        e.preventDefault();
        handleInput("Backspace");
        resetMobileInput();
      }
      return;
    }
    if (k === "ENTER" || k === "BACKSPACE" || /^[A-Z]$/.test(k)) {
      handleInput(k);
    }
  });

  resetBtn.addEventListener("click", () => {
    const lastGuess = guesses[guesses.length - 1];
    if (lastGuess === target) {
      loadWord(wordIndex + 1);
    } else {
      loadWord(wordIndex);
    }
  });

  window.addEventListener("resize", renderGrid);

  msgEl.textContent = `Mot ${wordIndex + 1}/${WORDS.length} (${target.length} lettres)`;
  renderGrid();
  renderKeyboard();
  loadDictionary();
})();