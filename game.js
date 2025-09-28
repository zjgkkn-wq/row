class Node {
  constructor(id, type, name, description, adjacentNodes = []) {
    this.id = id;
    this.type = type; // 'location' или 'npc'
    this.name = name;
    this.description = description;
    this.adjacentNodes = adjacentNodes; // массив ID смежных вершин
  }

  isLocation() {
    return this.type === "location";
  }

  isNPC() {
    return this.type === "npc";
  }

  addAdjacentNode(nodeId) {
    if (!this.adjacentNodes.includes(nodeId)) {
      this.adjacentNodes.push(nodeId);
    }
  }

  hasAdjacentNode(nodeId) {
    return this.adjacentNodes.includes(nodeId);
  }
}

class HistoryEntry {
  constructor(gameDay, text) {
    this.gameDay = gameDay;
    this.text = text;
  }
}

class Journal {
  constructor() {
    this.summary = "";
    this.recentEntries = []; // массив HistoryEntry
    this.maxRecentEntries = 60; // Максимум записей для передачи в промпт
    this.compressionBatchSize = 20; // Сколько записей сжимаем за раз
  }

  addEntry(gameDay, text) {
    const entry = new HistoryEntry(gameDay, text);
    this.recentEntries.push(entry);
  }

  needsCompression() {
    return this.recentEntries.length > this.maxRecentEntries;
  }

  compressEntries(newSummary) {
    if (this.recentEntries.length > this.maxRecentEntries) {
      console.log(
        `Сжатие журнала: ${this.recentEntries.length} записей → сжимаем первые ${this.compressionBatchSize}`,
      );

      const compressedEntries = this.recentEntries.slice(
        0,
        this.compressionBatchSize,
      );
      this.recentEntries = this.recentEntries.slice(this.compressionBatchSize);
      this.summary = newSummary;

      console.log(
        `Результат: ${compressedEntries.length} записей сжато → ${this.recentEntries.length} записей осталось + summary`,
      );
    }
  }

  getEntriesToCompress() {
    if (this.recentEntries.length > this.maxRecentEntries) {
      return this.recentEntries.slice(0, this.compressionBatchSize);
    }
    return [];
  }
}

class GameAction {
  constructor(type, text, event = null, nextNodeId) {
    this.type = type; // 'transition' или 'generated'
    this.text = text;
    this.event = event; // событие для дневника, может быть null
    this.nextNodeId = nextNodeId;
  }

  isTransition() {
    return this.type === "transition";
  }

  isGenerated() {
    return this.type === "generated";
  }

  hasEvent() {
    return this.event !== null && this.event.trim() !== "";
  }
}

class Game {
  constructor(worldGraph = new Map(), gameConfig = {}) {
    this.currentNode = null; // текущая вершина (Node)
    this.worldGraph = worldGraph; // граф мира (id -> Node)
    this.globalJournal = new Journal(); // глобальный журнал событий
    this.localJournals = new Map(); // локальные журналы для вершин (nodeId -> Journal)
    this.gameDay = 1; // текущий игровой день

    // Инициализация LLM компонентов
    this.gameConfig = gameConfig;
    this.llmProvider = null;
    this.promptBuilder = null;

    if (gameConfig.geminiApiKey) {
      import("./llm-provider.js").then((module) => {
        this.llmProvider = new module.LLMProvider(
          gameConfig.geminiApiKey,
          gameConfig.llmModel || "gemini-1.5-flash",
        );
      });
    }

    import("./prompt-builder.js").then((module) => {
      this.promptBuilder = new module.PromptBuilder();
    });

    // Устанавливаем начальную вершину (первую локацию в графе)
    if (this.worldGraph.size > 0) {
      for (const [nodeId, node] of this.worldGraph) {
        if (node.isLocation()) {
          this.currentNode = node;
          break;
        }
      }
    }
  }

  /**
   * Получает текущую вершину
   * @returns {Node|null}
   */
  getCurrentNode() {
    return this.currentNode;
  }

  /**
   * Переходит к указанной вершине
   * @param {string} nodeId - ID целевой вершины
   * @returns {boolean} - успешность перехода
   */
  transition(nodeId) {
    if (!this.worldGraph.has(nodeId)) {
      console.error(`Вершина ${nodeId} не существует`);
      return false;
    }

    this.currentNode = this.worldGraph.get(nodeId);
    return true;
  }

  /**
   * Рендерит текущую вершину
   * @returns {Promise<Object|null>} - результат рендера или null при ошибке
   */
  async render() {
    if (!this.currentNode) {
      return null;
    }

    let text = "";
    let generatedActions = [];

    // Получаем действия-переходы (всегда доступны)
    const transitionActions = this.getTransitionActions();

    // Если LLM настроен, генерируем контент
    if (this.llmProvider && this.promptBuilder) {
      try {
        if (this.currentNode.isNPC()) {
          // Генерируем диалог с НПС
          const result = await this.generateNPCContent();
          if (result) {
            text = result.npc_response || "";
            if (result.player_options) {
              generatedActions = result.player_options.map(
                (option) =>
                  new GameAction(
                    "generated",
                    option.text,
                    option.event,
                    this.currentNode.id,
                  ),
              );
            }
          }
        } else if (this.currentNode.isLocation()) {
          // Генерируем события для локации
          const result = await this.generateLocationContent();
          if (result && result.player_options) {
            generatedActions = result.player_options.map(
              (option) =>
                new GameAction(
                  "generated",
                  option.text,
                  option.event,
                  this.currentNode.id,
                ),
            );
          }
        }
      } catch (error) {
        console.error("Ошибка генерации контента:", error);
      }
    }

    return {
      text: text,
      actions: [...transitionActions, ...generatedActions],
    };
  }

  /**
   * Создает действия-переходы для текущей вершины
   * @returns {GameAction[]} - массив действий-переходов
   */
  getTransitionActions() {
    if (!this.currentNode) {
      return [];
    }

    const actions = [];

    for (const adjacentNodeId of this.currentNode.adjacentNodes) {
      const adjacentNode = this.worldGraph.get(adjacentNodeId);
      if (!adjacentNode) continue;

      let actionText;

      if (this.currentNode.isLocation()) {
        if (adjacentNode.isLocation()) {
          // От локации к локации: действие перехода
          actionText = `Перейти: ${adjacentNode.name}`;
        } else if (adjacentNode.isNPC()) {
          // От локации к НПС: начать диалог
          actionText = `Поговорить: ${adjacentNode.name}`;
        }
        actions.push(
          new GameAction("transition", actionText, null, adjacentNodeId),
        );
      } else if (this.currentNode.isNPC()) {
        if (adjacentNode.isLocation()) {
          // От НПС к локации: закончить диалог
          actions.push(
            new GameAction(
              "generated",
              "Закончить диалог",
              null,
              adjacentNodeId,
            ),
          );
        }
        // НПС не могут переходить к другим НПС напрямую
      }
    }

    return actions;
  }

  /**
   * Генерирует контент для НПС используя LLM
   * @returns {Promise<Object|null>} - результат запроса к LLM
   */
  async generateNPCContent() {
    if (!this.llmProvider || !this.promptBuilder) {
      return null;
    }

    const globalJournal = this.getGlobalJournal();
    const localJournal = this.getLocalJournal(this.currentNode.id);

    const prompt = this.promptBuilder.buildNPCPrompt(
      this.currentNode,
      globalJournal,
      localJournal,
      this.worldGraph,
    );

    return await this.llmProvider.query(prompt);
  }

  /**
   * Генерирует контент для локации используя LLM
   * @returns {Promise<Object|null>} - результат запроса к LLM
   */
  async generateLocationContent() {
    if (!this.llmProvider || !this.promptBuilder) {
      return null;
    }

    const globalJournal = this.getGlobalJournal();
    const localJournal = this.getLocalJournal(this.currentNode.id);

    const prompt = this.promptBuilder.buildLocationPrompt(
      this.currentNode,
      globalJournal,
      localJournal,
      this.worldGraph,
    );

    return await this.llmProvider.query(prompt);
  }

  /**
   * Получает глобальный журнал
   * @returns {Journal}
   */
  getGlobalJournal() {
    return this.globalJournal;
  }

  /**
   * Получает локальный журнал для указанной вершины
   * @param {string} nodeId - ID вершины
   * @returns {Journal}
   */
  getLocalJournal(nodeId) {
    if (!this.localJournals.has(nodeId)) {
      this.localJournals.set(nodeId, new Journal());
    }
    return this.localJournals.get(nodeId);
  }

  /**
   * Добавляет событие в глобальный журнал
   * @param {string} eventText - текст события
   */
  async addGlobalEvent(eventText) {
    if (eventText && eventText.trim() !== "") {
      this.globalJournal.addEntry(this.gameDay, eventText);

      // Проверяем, нужно ли сжатие
      if (this.globalJournal.needsCompression()) {
        await this.compressJournal(this.globalJournal);
      }
    }
  }

  /**
   * Добавляет событие в локальный журнал вершины
   * @param {string} nodeId - ID вершины
   * @param {string} eventText - текст события
   */
  async addLocalEvent(nodeId, eventText) {
    if (eventText && eventText.trim() !== "") {
      const localJournal = this.getLocalJournal(nodeId);
      localJournal.addEntry(this.gameDay, eventText);

      // Проверяем, нужно ли сжатие
      if (localJournal.needsCompression()) {
        await this.compressJournal(localJournal);
      }
    }
  }

  /**
   * Увеличивает игровой день
   */
  advanceDay() {
    this.gameDay++;
  }

  /**
   * Получает текущий игровой день
   * @returns {number}
   */
  getCurrentDay() {
    return this.gameDay;
  }

  /**
   * Сжимает журнал через LLM
   * @param {Journal} journal - журнал для сжатия
   */
  async compressJournal(journal) {
    if (!this.llmProvider || !this.promptBuilder) {
      console.warn("LLM не настроен, пропускаем сжатие журнала");
      return;
    }

    const entriesToCompress = journal.getEntriesToCompress();
    if (entriesToCompress.length === 0) {
      return;
    }

    try {
      const prompt = this.promptBuilder.buildSummarizationPrompt(
        entriesToCompress,
        journal.summary,
      );

      const result = await this.llmProvider.query(prompt);

      if (result && result.summary) {
        // Обновляем журнал с новой суммаризацией
        journal.compressEntries(result.summary);
        console.log(`LLM суммаризация завершена успешно`);
      } else {
        console.error("LLM не вернул корректную суммаризацию:", result);
        // Fallback к простой суммаризации
        const fallbackSummary = `Ранее произошло ${entriesToCompress.length} событий: ${entriesToCompress
          .slice(-3)
          .map((e) => e.text)
          .join("; ")}.`;
        const newSummary = journal.summary
          ? `${journal.summary} ${fallbackSummary}`
          : fallbackSummary;
        journal.compressEntries(newSummary);
      }
    } catch (error) {
      console.error("Ошибка сжатия журнала через LLM:", error);
      // Fallback к простой суммаризации
      const fallbackSummary = `Ранее произошло ${entriesToCompress.length} событий: ${entriesToCompress
        .slice(-3)
        .map((e) => e.text)
        .join("; ")}.`;
      const newSummary = journal.summary
        ? `${journal.summary} ${fallbackSummary}`
        : fallbackSummary;
      journal.compressEntries(newSummary);
    }
  }
}

// UI функции
function initializeUI() {
  document.getElementById("world-file-input").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      import("./world-loader.js").then((module) => {
        const loader = new module.WorldLoader();
        const loadResult = loader.loadFromDOT(e.target.result);
        window.game = new Game(loadResult.worldGraph, loadResult.gameConfig);

        document.getElementById("game-loader").style.display = "none";
        document.getElementById("game-container").style.display = "block";

        initializeJournalsUI();
        render();
      });
    };
    reader.readAsText(file);
  };
}

function initializeJournalsUI() {
  const toggleButton = document.getElementById("toggle-journals");
  const journalsContainer = document.getElementById("journals-container");

  toggleButton.onclick = () => {
    const isHidden = journalsContainer.classList.contains("hidden");

    if (isHidden) {
      journalsContainer.classList.remove("hidden");
      toggleButton.textContent = "Скрыть дневник";
      updateJournalsDisplay();
    } else {
      journalsContainer.classList.add("hidden");
      toggleButton.textContent = "Дневник путешествий";
    }
  };
}

function updateJournalsDisplay() {
  if (!window.game) return;

  // Обновляем глобальный журнал
  const globalJournal = window.game.getGlobalJournal();
  const globalContent = document.getElementById("global-journal-content");
  renderJournalContent(globalContent, globalJournal);

  // Обновляем локальный журнал текущей вершины
  const currentNode = window.game.getCurrentNode();
  if (currentNode) {
    const localJournal = window.game.getLocalJournal(currentNode.id);
    const localContent = document.getElementById("local-journal-content");

    // Обновляем заголовок с именем текущей вершины
    const localTitle = document.querySelector(
      ".journal-section:nth-child(2) h3",
    );
    if (localTitle) {
      localTitle.textContent = `История: ${currentNode.name}`;
    }

    renderJournalContent(localContent, localJournal);
  }
}

function renderJournalContent(container, journal) {
  let html = "";

  // Отображаем суммаризированную историю, если есть (точно как в промптах)
  if (journal.summary && journal.summary.trim() !== "") {
    html += `
      <div class="journal-summary">
        <div class="summary-title">Краткая история прошлых событий:</div>
        <div class="summary-text">${journal.summary}</div>
      </div>
    `;
  }

  // Получаем все записи (точно то же что идет в промпты)
  const entries = journal.recentEntries;

  if (
    entries.length === 0 &&
    (!journal.summary || journal.summary.trim() === "")
  ) {
    container.innerHTML = '<div class="journal-empty">Записей нет</div>';
    return;
  }

  // Добавляем заголовок для недавних событий (как в промптах)
  if (entries.length > 0) {
    html += `
      <div class="journal-section-title">Недавние события:</div>
    `;

    // Записи отображаются в том же порядке и формате что и в промптах
    entries.forEach((entry) => {
      html += `
        <div class="journal-entry">
          <div class="journal-text">День ${entry.gameDay}: ${entry.text}</div>
        </div>
      `;
    });
  }

  container.innerHTML = html;

  // Прокручиваем вниз к последним записям
  container.scrollTop = container.scrollHeight;
}

async function render() {
  showLoadingState();

  try {
    const result = await window.game.render();
    const node = window.game.getCurrentNode();

    document.getElementById("location-name").textContent = node.name;
    document.getElementById("location-description").textContent =
      node.description;

    const npcDiv = document.getElementById("npc-dialogue");
    if (node.isNPC()) {
      npcDiv.style.display = "block";
      document.getElementById("npc-name").textContent = node.name;
      document.getElementById("npc-text").textContent = result.text;
      await window.game.addLocalEvent(node.id, `${node.name}: ${result.text}`);
    } else {
      npcDiv.style.display = "none";
    }

    const container = document.querySelector(".actions-container");
    container.innerHTML = "";

    result.actions.forEach((action) => {
      const btn = document.createElement("button");
      let className = "action-button";

      if (action.isTransition()) {
        className += " transition-action";
      } else if (action.hasEvent()) {
        className += " event-action";
      }

      btn.className = className;
      btn.textContent = action.text;
      btn.onclick = async () => {
        // Журналирование согласно CONCEPT.md
        if (action.isGenerated()) {
          // Для generated действий: event в глобальный, text в локальный
          if (action.hasEvent()) {
            await window.game.addGlobalEvent(action.event);
          }
          await window.game.addLocalEvent(
            window.game.getCurrentNode().id,
            `Игрок: ${action.text}`,
          );
        }

        const success = window.game.transition(action.nextNodeId);
        if (success) {
          await render();
          updateJournalsDisplay();
        }
      };
      container.appendChild(btn);
    });
  } catch (error) {
    console.error("Ошибка рендера:", error);
  } finally {
    hideLoadingState();
  }
}

function showLoadingState() {
  const container = document.querySelector(".actions-container");
  container.innerHTML = "";

  const loadingDiv = document.createElement("div");
  loadingDiv.className = "loading";
  loadingDiv.textContent = "Генерируется контент...";
  container.appendChild(loadingDiv);
}

function hideLoadingState() {
  // Скрытие индикатора загрузки происходит в основной функции render
}

// Инициализация при загрузке DOM
if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    initializeUI();

    // Инструкции для дебага в консоли
    console.log("Ripples of Words - Debug инструкции:");
    console.log(
      "Чтобы включить дебаг промптов, выполните в консоли: window.DEBUG_PROMPTS = true",
    );
    console.log("Чтобы отключить дебаг промптов: window.DEBUG_PROMPTS = false");
  });
}

export {
  Node,
  HistoryEntry,
  Journal,
  GameAction,
  Game,
  initializeUI,
  render,
  updateJournalsDisplay,
};
