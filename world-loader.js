import { Node } from "./game.js";

class WorldLoader {
  constructor() {
    this.nodes = new Map(); // id -> Node
    this.gameConfig = {}; // конфигурация игры (API ключи и т.д.)
  }

  /**
   * Загружает мир из DOT файла
   * @param {string} dotContent - содержимое DOT файла
   * @returns {Object} - объект с графом узлов и конфигурацией
   */
  loadFromDOT(dotContent) {
    this.nodes.clear();
    this.gameConfig = {};

    // Парсим узлы
    this.parseNodes(dotContent);

    // Парсим связи
    this.parseEdges(dotContent);

    return {
      worldGraph: this.nodes,
      gameConfig: this.gameConfig,
    };
  }

  /**
   * Парсит узлы из DOT содержимого
   * @param {string} dotContent
   */
  parseNodes(dotContent) {
    // Регулярное выражение для узлов с атрибутами
    // Пример: gate [type="location", name="Городские врата", description="..."]
    const nodeRegex = /(\w+)\s*\[\s*([^\]]+)\s*\]/g;

    let match;
    while ((match = nodeRegex.exec(dotContent)) !== null) {
      const nodeId = match[1];
      const attributesStr = match[2];

      const attributes = this.parseAttributes(attributesStr);

      // Проверяем, является ли узел конфигурационным
      if (attributes.type === "config") {
        this.parseConfigNode(nodeId, attributes);
        continue;
      }

      const node = new Node(
        nodeId,
        attributes.type || "location",
        attributes.name || nodeId,
        attributes.description || "",
        [],
      );

      this.nodes.set(nodeId, node);
    }
  }

  /**
   * Парсит конфигурационный узел
   * @param {string} nodeId - ID узла
   * @param {Object} attributes - атрибуты узла
   */
  parseConfigNode(nodeId, attributes) {
    // Извлекаем конфигурационные параметры
    if (attributes.gemini_api_key) {
      this.gameConfig.geminiApiKey = attributes.gemini_api_key;
    }

    if (attributes.llm_model) {
      this.gameConfig.llmModel = attributes.llm_model;
    }

    // Можно добавить другие конфигурационные параметры
    console.log(`Загружен конфиг узел: ${nodeId}`, this.gameConfig);
  }

  /**
   * Парсит связи между узлами из DOT содержимого
   * @param {string} dotContent
   */
  parseEdges(dotContent) {
    // Регулярное выражение для ориентированных связей
    // Пример: gate -> city
    const directedEdgeRegex = /(\w+)\s*->\s*(\w+)/g;

    // Регулярное выражение для неориентированных связей
    // Пример: village -- forest
    const undirectedEdgeRegex = /(\w+)\s*--\s*(\w+)/g;

    // Парсим ориентированные связи
    let match;
    while ((match = directedEdgeRegex.exec(dotContent)) !== null) {
      const fromId = match[1];
      const toId = match[2];

      // Добавляем связь только в одну сторону для ориентированного графа
      if (this.nodes.has(fromId) && this.nodes.has(toId)) {
        this.nodes.get(fromId).addAdjacentNode(toId);

        // Если целевая вершина - NPC, автоматически добавляем обратную связь
        // для возможности "завершить диалог"
        const targetNode = this.nodes.get(toId);
        if (targetNode.isNPC()) {
          targetNode.addAdjacentNode(fromId);
        }
      }
    }

    // Парсим неориентированные связи
    while ((match = undirectedEdgeRegex.exec(dotContent)) !== null) {
      const nodeId1 = match[1];
      const nodeId2 = match[2];

      // Добавляем связь в обе стороны для неориентированного графа
      if (this.nodes.has(nodeId1) && this.nodes.has(nodeId2)) {
        this.nodes.get(nodeId1).addAdjacentNode(nodeId2);
        this.nodes.get(nodeId2).addAdjacentNode(nodeId1);
      }
    }
  }

  /**
   * Парсит атрибуты узла из строки
   * @param {string} attributesStr - строка атрибутов
   * @returns {Object} - объект с атрибутами
   */
  parseAttributes(attributesStr) {
    const attributes = {};

    // Регулярное выражение для атрибутов вида key="value", key='value' или key=value
    const attrRegex = /(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\w+))/g;

    let match;
    while ((match = attrRegex.exec(attributesStr)) !== null) {
      const key = match[1];
      // Значение может быть в группе 2 (двойные кавычки), 3 (одинарные кавычки) или 4 (без кавычек)
      const value = match[2] || match[3] || match[4];
      attributes[key] = value;
    }

    return attributes;
  }
}

export { WorldLoader };
