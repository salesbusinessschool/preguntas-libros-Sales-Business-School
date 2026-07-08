(function () {
  const configNode = document.getElementById("sbs-books-quiz-config");
  const rootNode = document.querySelector(".sbs-books-quiz");
  const questionNode = document.getElementById("sbs-quiz-question");
  const resultNode = document.getElementById("sbs-quiz-result");
  const progressBar = document.getElementById("sbs-quiz-progress-bar");
  const progressText = document.getElementById("sbs-quiz-progress-text");
  const stepLabel = document.getElementById("sbs-quiz-step-label");
  const backButton = document.getElementById("sbs-quiz-back");
  const restartButton = document.getElementById("sbs-quiz-restart");
  const startButton = document.getElementById("sbs-quiz-start");

  if (!configNode || !rootNode || !questionNode || !resultNode || !progressBar || !progressText || !stepLabel || !backButton || !restartButton || !startButton) {
    return;
  }

  let config = {};
  let questions = [];
  let program = {};
  let books = [];
  let currentIndex = 0;
  let answers = [];
  let hasStarted = false;

  const escapeHtml = (value) =>
    String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const normalize = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  const normalizeList = (value) =>
    String(value || "")
      .split("|")
      .map((item) => item.trim())
      .filter(Boolean);

  const parseCsv = (input) => {
    const rows = [];
    let field = "";
    let row = [];
    let insideQuotes = false;

    for (let index = 0; index < input.length; index += 1) {
      const character = input[index];
      const nextCharacter = input[index + 1];

      if (character === '"') {
        if (insideQuotes && nextCharacter === '"') {
          field += '"';
          index += 1;
        } else {
          insideQuotes = !insideQuotes;
        }
        continue;
      }

      if (character === "," && !insideQuotes) {
        row.push(field);
        field = "";
        continue;
      }

      if ((character === "\n" || character === "\r") && !insideQuotes) {
        if (character === "\r" && nextCharacter === "\n") {
          index += 1;
        }
        row.push(field);
        if (row.some((value) => value !== "")) {
          rows.push(row);
        }
        row = [];
        field = "";
        continue;
      }

      field += character;
    }

    if (field !== "" || row.length) {
      row.push(field);
      rows.push(row);
    }

    return rows;
  };

  const mapBooksFromCsv = (csvText) => {
    const rows = parseCsv(csvText);
    if (!rows.length) {
      return [];
    }

    const headers = rows[0];

    return rows
      .slice(1)
      .map((row) => {
        const data = {};

        headers.forEach((header, index) => {
          data[header] = row[index] || "";
        });

        return {
          id: data.id || "",
          title: data.Title || "",
          permalink: data.Permalink || "",
          excerpt: data.Excerpt || "",
          authors: normalizeList(data["Autor del libro"]),
          themes: normalizeList(data["Temática del libro"]),
          image: normalizeList(data["Image URL"])[0] || "",
          purchaseLink: normalizeList(data.enlace_de_compra)[0] || "",
          reviewLink: normalizeList(data.enlace_resena_libro)[0] || "",
        };
      })
      .filter((book) => book.title);
  };

  const loadConfig = async () => {
    if (configNode.textContent.trim()) {
      config = JSON.parse(configNode.textContent);
    } else if (configNode.dataset.configUrl) {
      const response = await fetch(configNode.dataset.configUrl);
      config = await response.json();
    } else if (window.SBSBooksQuizConfig) {
      config = window.SBSBooksQuizConfig;
    }

    questions = Array.isArray(config.questions) ? config.questions : [];
    program = config.program || {};
    books = Array.isArray(config.books) ? config.books : [];
  };

  const loadBooks = async () => {
    if (books.length) {
      return books;
    }

    if (!config.dataSource) {
      return [];
    }

    const response = await fetch(config.dataSource);
    const csvText = await response.text();
    books = mapBooksFromCsv(csvText);
    return books;
  };

  const buildReason = (book, selectedThemes) => {
    const themeLine = (book.themes || []).slice(0, 2).join(" + ");
    const strongTheme = (book.themes || []).find((theme) => selectedThemes.includes(theme));

    if (strongTheme) {
      return `Te encaja porque ataca justo tu foco de ${strongTheme.toLowerCase()} y lo aterriza en lectura accionable.`;
    }

    if (themeLine) {
      return `Te encaja por su mezcla de ${themeLine.toLowerCase()} y por lo facil que es llevarlo al trabajo real.`;
    }

    return "Te encaja porque combina ideas utiles, lectura ligera y aplicacion real para septiembre.";
  };

  const scoreBooks = () => {
    const themeScores = {};
    const signals = [];

    answers.forEach((answer) => {
      const weights = answer.weights || {};

      Object.keys(weights).forEach((theme) => {
        themeScores[theme] = (themeScores[theme] || 0) + Number(weights[theme] || 0);
      });

      (answer.signals || []).forEach((signal) => signals.push(normalize(signal)));
    });

    const selectedThemes = Object.keys(themeScores).sort(
      (left, right) => (themeScores[right] || 0) - (themeScores[left] || 0)
    );

    const ranked = books
      .map((book) => {
        const searchable = normalize(
          [book.title, book.excerpt, (book.authors || []).join(" "), (book.themes || []).join(" ")]
            .filter(Boolean)
            .join(" ")
        );

        let score = 0;

        (book.themes || []).forEach((theme) => {
          score += themeScores[theme] || 0;
        });

        signals.forEach((signal) => {
          if (signal && searchable.includes(signal)) {
            score += 0.75;
          }
        });

        if (selectedThemes.length && (book.themes || []).includes(selectedThemes[0])) {
          score += 1.5;
        }

        if (book.excerpt) {
          score += 0.5;
        }

        return {
          ...book,
          score,
          reason: buildReason(book, selectedThemes),
        };
      })
      .sort((left, right) => right.score - left.score);

    return {
      winner: ranked[0],
      alternates: ranked.slice(1, 3),
      selectedThemes,
    };
  };

  const renderQuestion = () => {
    const item = questions[currentIndex];
    const selectedLabel = answers[currentIndex]?.label;
    const progress = ((currentIndex + 1) / questions.length) * 100;

    rootNode.classList.remove("is-result-mode");
    if (hasStarted) {
      rootNode.classList.remove("is-intro");
      rootNode.classList.add("is-started");
    } else {
      rootNode.classList.add("is-intro");
      rootNode.classList.remove("is-started");
    }

    progressBar.style.width = `${progress}%`;
    progressText.textContent = `Pregunta ${currentIndex + 1} de ${questions.length}`;
    stepLabel.textContent = item.eyebrow;
    backButton.disabled = currentIndex === 0;
    restartButton.classList.add("is-hidden");
    resultNode.classList.add("is-hidden");

    const optionsMarkup = item.options
      .map((option, index) => {
        const isSelected = selectedLabel === option.label;

        return `
          <button
            type="button"
            class="quiz-option${isSelected ? " is-selected" : ""}"
            data-option-index="${index}"
          >
            <span class="quiz-option__check">${isSelected ? "✓" : String.fromCharCode(65 + index)}</span>
            <span class="quiz-option__label">${escapeHtml(option.label)}</span>
          </button>
        `;
      })
      .join("");

    questionNode.innerHTML = `
      <article class="quiz-card">
        <div class="quiz-card__header">
          <div>
            <span class="quiz-card__step">${escapeHtml(item.step)}</span>
            <p class="quiz-card__eyebrow">${escapeHtml(item.eyebrow)}</p>
          </div>
          <span class="quiz-card__pill">Verano</span>
        </div>
        <h2>${escapeHtml(item.question)}</h2>
        <div class="quiz-options">${optionsMarkup}</div>
      </article>
    `;
  };

  const selectOption = (index) => {
    const item = questions[currentIndex];
    if (!item || !item.options || !item.options[index]) {
      return;
    }

    answers[currentIndex] = item.options[index];

    if (currentIndex < questions.length - 1) {
      hasStarted = true;
      rootNode.classList.add("is-started");
      currentIndex += 1;
      renderQuestion();
      return;
    }

    renderResult();
  };

  const resetToIntro = () => {
    currentIndex = 0;
    answers = [];
    hasStarted = false;
    resultNode.classList.add("is-hidden");
    rootNode.classList.remove("is-result-mode");
    rootNode.classList.remove("is-started");
    renderQuestion();
    rootNode.classList.add("is-intro");
    rootNode.classList.remove("is-started");
  };

  const renderResult = () => {
    const { winner, alternates, selectedThemes } = scoreBooks();

    if (!winner) {
      return;
    }

    const authors = (winner.authors || []).length ? winner.authors.join(", ") : "Seleccion de Sales Business School";
    const bullets = Array.isArray(program.bullets)
      ? program.bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
      : "";

    const alternateMarkup = alternates
      .map((book) => `
        <article class="quiz-alt-card">
          <div class="quiz-alt-card__cover">
            ${book.image ? `<img src="${escapeHtml(book.image)}" alt="${escapeHtml(book.title)}">` : `<div class="quiz-alt-card__cover-fallback">Sales Business School</div>`}
          </div>
          <div>
            <p class="quiz-alt-card__theme">${escapeHtml((book.themes || []).join(" · "))}</p>
            <h4>${escapeHtml(book.title)}</h4>
            <p>${escapeHtml(book.reason)}</p>
          </div>
          <div class="quiz-alt-card__links">
            ${book.purchaseLink ? `<a href="${escapeHtml(book.purchaseLink)}" target="_blank" rel="noopener noreferrer">Ver libro</a>` : ""}
            ${book.reviewLink ? `<a href="${escapeHtml(book.reviewLink)}" target="_blank" rel="noopener noreferrer">Ver reseña</a>` : ""}
          </div>
        </article>
      `)
      .join("");

    questionNode.innerHTML = "";
    rootNode.classList.add("is-result-mode");
    resultNode.innerHTML = `
      <div class="quiz-result__grid">
        <article class="quiz-result__main">
          <p class="quiz-result__eyebrow">Tu libro para este verano</p>
          <div class="quiz-result__hero">
            <div class="quiz-result__cover">
              ${winner.image ? `<img src="${escapeHtml(winner.image)}" alt="${escapeHtml(winner.title)}">` : `<div class="quiz-result__cover-fallback">Sales Business School</div>`}
            </div>
            <div class="quiz-result__copy">
              <span class="quiz-result__badge">${escapeHtml((winner.themes || []).join(" · "))}</span>
              <h3>${escapeHtml(winner.title)}</h3>
              <p class="quiz-result__author">${escapeHtml(authors)}</p>
              <p class="quiz-result__reason">${escapeHtml(winner.reason)}</p>
              <p class="quiz-result__excerpt">${escapeHtml(winner.excerpt || "Una lectura con aplicacion directa para volver de verano con criterio, metodo y ventaja comercial.")}</p>
              <div class="quiz-result__links">
                ${winner.purchaseLink ? `<a class="quiz-button quiz-button--book" href="${escapeHtml(winner.purchaseLink)}" target="_blank" rel="noopener noreferrer">Quiero este libro</a>` : ""}
              </div>
            </div>
          </div>
        </article>
        <aside class="quiz-result__summary">
          <p class="quiz-result__eyebrow">Por que ha salido este</p>
          <ul>
            <li>Tu foco dominante: ${escapeHtml((selectedThemes[0] || "desarrollo comercial").toLowerCase())}.</li>
            <li>Has priorizado aplicacion real sobre teoria suelta.</li>
            <li>El resultado esta cruzado con el catalogo completo de libros de Sales Business School.</li>
          </ul>
        </aside>
      </div>
      <section class="quiz-alt">
        <div class="quiz-alt__head">
          <h3>Otras opciones cercanas a tu perfil</h3>
          <p>Si quieres comparar antes de decidir, aqui tienes dos alternativas muy alineadas contigo.</p>
        </div>
        <div class="quiz-alt__grid">${alternateMarkup}</div>
      </section>
      <section class="quiz-cta">
        <div class="quiz-cta__copy">
          <p class="quiz-result__eyebrow">Siguiente paso natural</p>
          <h3>¿Sabes que Sales Business School tiene un programa intensivo para verano y que puede ayudarte a volver en septiembre con mucho más nivel comercial?</h3>
          <p>${escapeHtml(program.body || "")}</p>
          <div class="quiz-cta__benefits">
            <article class="quiz-cta__benefit">
              <strong>Más método</strong>
              <span>Para estructurar mejor conversaciones, oportunidades y cierres.</span>
            </article>
            <article class="quiz-cta__benefit">
              <strong>Más criterio</strong>
              <span>Para vender con una mirada más consultiva y menos improvisada.</span>
            </article>
            <article class="quiz-cta__benefit">
              <strong>Más aplicación real</strong>
              <span>Para aterrizar lo aprendido en tu trabajo mientras aún es verano.</span>
            </article>
          </div>
          <ul>${bullets}</ul>
          <div class="quiz-result__links">
            <a class="quiz-button quiz-button--primary" href="${escapeHtml(program.primaryUrl || "#")}" target="_blank" rel="noopener noreferrer">${escapeHtml(program.primaryLabel || "Quiero saber mas")}</a>
          </div>
        </div>
        <div class="quiz-cta__panel">
          <span class="quiz-cta__tag">Sales Business School Online</span>
          <h4>${escapeHtml(program.subtitle || "")}</h4>
          <p>Un cierre mas natural para convertir interes en una siguiente conversacion cualificada.</p>
        </div>
      </section>
      <div class="quiz-result__footer">
        <button type="button" class="quiz-button quiz-button--ghost" id="sbs-quiz-result-restart">Volver a hacer el test</button>
      </div>
    `;

    resultNode.classList.remove("is-hidden");
    restartButton.classList.remove("is-hidden");
    progressBar.style.width = "100%";
    progressText.textContent = "Resultado listo";
    stepLabel.textContent = "Tu lectura de verano ya esta elegida";

    const resultRestart = document.getElementById("sbs-quiz-result-restart");
    if (resultRestart) {
      resultRestart.addEventListener("click", resetToIntro);
    }
  };

  backButton.addEventListener("click", () => {
    if (currentIndex === 0) {
      return;
    }

    currentIndex -= 1;
    renderQuestion();
  });

  restartButton.addEventListener("click", () => {
    resetToIntro();
  });

  startButton.addEventListener("click", () => {
    hasStarted = true;
    rootNode.classList.remove("is-intro");
    rootNode.classList.add("is-started");
    renderQuestion();
  });

  questionNode.addEventListener("click", (event) => {
    const optionButton = event.target.closest("[data-option-index]");
    if (!optionButton) {
      return;
    }

    event.preventDefault();
    selectOption(Number(optionButton.getAttribute("data-option-index")));
  });

  questionNode.addEventListener("keydown", (event) => {
    const optionButton = event.target.closest("[data-option-index]");
    if (!optionButton) {
      return;
    }

    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }

    event.preventDefault();
    selectOption(Number(optionButton.getAttribute("data-option-index")));
  });

  loadConfig()
    .then(loadBooks)
    .then((loadedBooks) => {
      if (!questions.length || !loadedBooks.length) {
        questionNode.innerHTML = `
          <article class="quiz-card">
            <p class="quiz-card__eyebrow">No se pudo cargar el catalogo</p>
            <h2>La vista previa no ha podido leer los libros.</h2>
          </article>
        `;
        return;
      }

      renderQuestion();
    })
    .catch((error) => {
      console.error(error);
      questionNode.innerHTML = `
        <article class="quiz-card">
          <p class="quiz-card__eyebrow">Error de carga</p>
          <h2>No he podido levantar el catalogo del quiz en esta vista.</h2>
        </article>
      `;
    });
})();
