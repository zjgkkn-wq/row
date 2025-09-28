class PromptBuilder {
  constructor() {
    this.templates = {
      location: `[СИСТЕМНАЯ ИНСТРУКЦИЯ]
Ты — игровой движок. Сгенерируй 0-3 интересных и неожиданных действия для игрока в этой локации. Учитывай историю событий.

В поле text - описание действия, которое видит игрок (например: "Осмотреть старый колодец").
В поле event - важное событие, которое запомнит весь игровой мир и повлияет на будущие диалоги других персонажей (например: "Игрок нашел загадочную карту сокровищ"). Если действие обычное и не влияет на мир - оставь event как null.

Ответ верни в формате JSON.

[ОПИСАНИЕ ЛОКАЦИИ]
{{node.description}}

[ДОСТУПНЫЕ ПЕРЕХОДЫ]
{{adjacent_locations}}

[НПС В ЭТОЙ ЛОКАЦИИ]
{{adjacent_npcs}}

[КРАТКАЯ ИСТОРИЯ ПРОШЛЫХ СОБЫТИЙ В МИРЕ]
{{journal.summary}}

[НЕДАВНИЕ СОБЫТИЯ В МИРЕ]
{{journal.recent_entries}}

[ЧТО ПРОИСХОДИЛО В ЭТОЙ ЛОКАЦИИ ДАВНО]
{{location_history.summary}}

[ЧТО ПРОИСХОДИЛО В ЭТОЙ ЛОКАЦИИ НЕДАВНО]
{{location_history.recent_interactions}}

[ПРИМЕР ОТВЕТА В JSON]
{
  "player_options": [
    {
      "text": "Осмотреть старый колодец на площади.",
      "event": null
    },
    {
      "text": "Прислушаться к разговору стражников у ворот.",
      "event": "Игрок подслушал, что стражники обеспокоены пропажей торговца."
    }
  ]
}`,

      npc: `[СИСТЕМНАЯ ИНСТРУКЦИЯ]
Ты — NPC по имени {{npc.name}}. Сгенерируй ответ этому игроку и 1-3 варианта ответа для него. Учитывай свою биографию и события в мире.

В поле text - что говорит или делает игрок (например: "Расскажи о загадочных звуках").
В поле event - важное событие, которое запомнит весь игровой мир и повлияет на других персонажей (например: "Игрок узнал о древнем проклятии деревни"). Если разговор обычный - оставь event как null.

Ответ верни в формате JSON.

[БИОГРАФИЯ NPC]
{{npc.description}}

[ЛОКАЦИЯ ПЕРСОНАЖА]
{{current_location}}

[КРАТКАЯ ИСТОРИЯ ПРОШЛЫХ СОБЫТИЙ В МИРЕ]
{{journal.summary}}

[НЕДАВНИЕ СОБЫТИЯ В МИРЕ]
{{journal.recent_entries}}

[ИСТОРИЯ ПРОШЛЫХ РАЗГОВОРОВ С ТОБОЙ]
{{npc_history.summary}}

[НЕДАВНИЙ РАЗГОВОР С ТОБОЙ]
{{npc_history.recent_interactions}}

[ПРИМЕР ОТВЕТА В JSON]
{
  "npc_response": "Здравствуй, путник. Вижу, ты не из этих мест. Что привело тебя в нашу деревню?",
  "player_options": [
    {
      "text": "Я ищу работу. Есть какие-нибудь слухи?",
      "event": null
    },
    {
      "text": "Я слышал, у фермера Джона заболела корова. Я мог бы помочь.",
      "event": "Игрок предложил свою помощь фермеру Джону в лечении коровы."
    },
    {
      "text": "Просто прохожу мимо. Расскажи о себе.",
      "event": null
    }
  ]
}`,

      summarization: `[СИСТЕМНАЯ ИНСТРУКЦИЯ]
Ты — суммаризатор событий в игровом мире. Твоя задача — сжать список старых записей журнала в краткое, но информативное изложение. Сохрани ключевые события, персонажей и их взаимосвязи. Убери незначительные детали и повторения. Ответ должен быть связным текстом в один параграф.

Ответ верни в формате JSON.

[СТАРЫЕ ЗАПИСИ ДЛЯ СУММАРИЗАЦИИ]
{{old_entries}}

[ТЕКУЩАЯ СУММАРИЗАЦИЯ (если есть)]
{{current_summary}}

[ПРИМЕР ОТВЕТА В JSON]
{
  "summary": "Игрок прибыл в деревню и познакомился с местными жителями. Фермер Джон обратился за помощью — его корова Бесси заболела. Игрок согласился помочь и получил от трактирщика информацию о ветеринаре в соседнем городе."
}`,
    };
  }

  /**
   * Создает промпт для локации
   * @param {Node} node - узел локации
   * @param {Journal} globalJournal - глобальный журнал
   * @param {Journal} localJournal - локальный журнал локации
   * @param {Map} worldGraph - граф игрового мира
   * @returns {string} - готовый промпт
   */
  buildLocationPrompt(node, globalJournal, localJournal, worldGraph) {
    const recentGlobalEntries = this.formatJournalEntries(
      globalJournal.recentEntries,
    );
    const recentLocalEntries = this.formatJournalEntries(
      localJournal.recentEntries,
    );

    const adjacentInfo = this.getAdjacentNodesInfo(node, worldGraph);

    const variables = {
      "node.description": node.description,
      adjacent_locations: adjacentInfo.locations || "Нет доступных переходов.",
      adjacent_npcs: adjacentInfo.npcs || "Нет НПС в этой локации.",
      "journal.summary": globalJournal.summary || "Событий пока нет.",
      "journal.recent_entries": recentGlobalEntries || "Событий пока нет.",
      "location_history.summary":
        localJournal.summary || "В этой локации ничего не происходило.",
      "location_history.recent_interactions":
        recentLocalEntries || "В этой локации ничего не происходило.",
    };

    return this.fillTemplate(this.templates.location, variables);
  }

  /**
   * Создает промпт для NPC
   * @param {Node} node - узел NPC
   * @param {Journal} globalJournal - глобальный журнал
   * @param {Journal} localJournal - локальный журнал NPC
   * @param {Map} worldGraph - граф игрового мира
   * @returns {string} - готовый промпт
   */
  buildNPCPrompt(node, globalJournal, localJournal, worldGraph) {
    const recentGlobalEntries = this.formatJournalEntries(
      globalJournal.recentEntries,
    );
    const recentLocalEntries = this.formatJournalEntries(
      localJournal.recentEntries,
    );

    const currentLocation = this.getCurrentLocationInfo(node, worldGraph);

    const variables = {
      "npc.name": node.name,
      "npc.description": node.description,
      current_location: currentLocation || "Местоположение неизвестно.",
      "journal.summary": globalJournal.summary || "Событий пока нет.",
      "journal.recent_entries": recentGlobalEntries || "Событий пока нет.",
      "npc_history.summary":
        localJournal.summary || "Вы с этим NPC еще не общались.",
      "npc_history.recent_interactions":
        recentLocalEntries || "Вы с этим NPC еще не общались.",
    };

    return this.fillTemplate(this.templates.npc, variables);
  }

  /**
   * Создает промпт для суммаризации
   * @param {HistoryEntry[]} oldEntries - старые записи для суммаризации
   * @param {string} currentSummary - текущая суммаризация (если есть)
   * @returns {string} - готовый промпт
   */
  buildSummarizationPrompt(oldEntries, currentSummary = "") {
    const formattedEntries = this.formatJournalEntries(oldEntries);

    const variables = {
      old_entries: formattedEntries,
      current_summary: currentSummary || "Текущей суммаризации нет.",
    };

    return this.fillTemplate(this.templates.summarization, variables);
  }

  /**
   * Заменяет переменные в шаблоне
   * @param {string} template - шаблон с переменными
   * @param {Object} variables - объект с переменными
   * @returns {string} - готовый текст
   */
  fillTemplate(template, variables) {
    let result = template;

    for (const [key, value] of Object.entries(variables)) {
      const placeholder = `{{${key}}}`;
      result = result.replace(
        new RegExp(placeholder.replace(/[{}]/g, "\\$&"), "g"),
        value,
      );
    }

    return result;
  }

  /**
   * Форматирует записи журнала в текст
   * @param {HistoryEntry[]} entries - записи журнала
   * @returns {string} - отформатированный текст
   */
  formatJournalEntries(entries) {
    if (!entries || entries.length === 0) {
      return "";
    }

    return entries
      .map((entry) => `День ${entry.gameDay}: ${entry.text}`)
      .join("\n");
  }

  /**
   * Получает информацию о смежных узлах для локации
   * @param {Node} node - узел локации
   * @param {Map} worldGraph - граф игрового мира
   * @returns {Object} - объект с информацией о локациях и НПС
   */
  getAdjacentNodesInfo(node, worldGraph) {
    const locations = [];
    const npcs = [];

    for (const adjacentId of node.adjacentNodes) {
      const adjacentNode = worldGraph.get(adjacentId);
      if (!adjacentNode) continue;

      if (adjacentNode.isLocation()) {
        locations.push(`- ${adjacentNode.name}: ${adjacentNode.description}`);
      } else if (adjacentNode.isNPC()) {
        npcs.push(`- ${adjacentNode.name}: ${adjacentNode.description}`);
      }
    }

    return {
      locations: locations.length > 0 ? locations.join("\n") : "",
      npcs: npcs.length > 0 ? npcs.join("\n") : "",
    };
  }

  /**
   * Получает информацию о текущей локации НПС
   * @param {Node} npcNode - узел НПС
   * @param {Map} worldGraph - граф игрового мира
   * @returns {string} - описание локации где находится НПС
   */
  getCurrentLocationInfo(npcNode, worldGraph) {
    // НПС имеет смежную вершину - его локацию
    for (const adjacentId of npcNode.adjacentNodes) {
      const adjacentNode = worldGraph.get(adjacentId);
      if (adjacentNode && adjacentNode.isLocation()) {
        return `${adjacentNode.name}: ${adjacentNode.description}`;
      }
    }
    return "";
  }
}

export { PromptBuilder };
