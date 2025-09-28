class LLMProvider {
  constructor(apiKey, model = "gemini-1.5-flash") {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = "https://generativelanguage.googleapis.com/v1beta";
  }

  /**
   * Отправляет запрос к LLM и возвращает ответ в формате JSON
   * @param {string} prompt - промпт для модели
   * @returns {Promise<Object|null>} - распарсенный JSON ответ или null при ошибке
   */
  async query(prompt) {
    if (!this.apiKey) {
      console.error("LLM API key не настроен");
      return null;
    }

    // Дебаг вывод промпта в консоль
    if (window.DEBUG_PROMPTS) {
      console.group("🤖 LLM Prompt Debug");
      console.log("Prompt:", prompt);
      console.groupEnd();
    }

    try {
      const response = await fetch(
        `${this.baseUrl}/models/${this.model}:generateContent?key=${this.apiKey}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: prompt,
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.9,
              topK: 1,
              topP: 1,
              maxOutputTokens: 2048,
              stopSequences: [],
            },
            safetySettings: [
              {
                category: "HARM_CATEGORY_HARASSMENT",
                threshold: "BLOCK_MEDIUM_AND_ABOVE",
              },
              {
                category: "HARM_CATEGORY_HATE_SPEECH",
                threshold: "BLOCK_MEDIUM_AND_ABOVE",
              },
              {
                category: "HARM_CATEGORY_SEXUALLY_EXPLICIT",
                threshold: "BLOCK_MEDIUM_AND_ABOVE",
              },
              {
                category: "HARM_CATEGORY_DANGEROUS_CONTENT",
                threshold: "BLOCK_MEDIUM_AND_ABOVE",
              },
            ],
          }),
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          `LLM API error: ${response.status} ${response.statusText}`,
          errorText,
        );
        return null;
      }

      const data = await response.json();

      if (!data.candidates || data.candidates.length === 0) {
        console.error("LLM не вернула кандидатов ответов");
        return null;
      }

      const generatedText = data.candidates[0].content.parts[0].text;

      // Извлекаем JSON из markdown блока, если он там есть
      const cleanedJson = this.extractJsonFromResponse(generatedText);

      // Пытаемся распарсить JSON из ответа
      try {
        const result = JSON.parse(cleanedJson);

        // Дебаг вывод ответа в консоль
        if (window.DEBUG_PROMPTS) {
          console.group("🤖 LLM Response Debug");
          console.log("Raw response:", generatedText);
          console.log("Cleaned JSON:", cleanedJson);
          console.log("Parsed result:", result);
          console.groupEnd();
        }

        return result;
      } catch (parseError) {
        console.error(
          "Ошибка парсинга JSON из ответа LLM:",
          parseError,
          "Очищенный ответ:",
          cleanedJson,
          "Оригинальный ответ:",
          generatedText,
        );
        return null;
      }
    } catch (error) {
      console.error("Ошибка запроса к LLM:", error);
      return null;
    }
  }

  /**
   * Извлекает JSON из ответа, удаляя markdown блоки если они есть
   * @param {string} response - ответ от LLM
   * @returns {string} - очищенный JSON
   */
  extractJsonFromResponse(response) {
    // Убираем возможные markdown блоки ```json...```
    let cleaned = response.trim();

    // Ищем JSON блок в markdown
    const jsonBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (jsonBlockMatch) {
      cleaned = jsonBlockMatch[1].trim();
    }

    // Убираем возможные префиксы и постфиксы
    cleaned = cleaned.replace(/^.*?(\{[\s\S]*\}).*?$/s, "$1");

    return cleaned;
  }

  /**
   * Проверяет, настроен ли провайдер
   * @returns {boolean}
   */
  isConfigured() {
    return Boolean(this.apiKey);
  }

  /**
   * Получает информацию о конфигурации
   * @returns {Object}
   */
  getConfig() {
    return {
      model: this.model,
      hasApiKey: Boolean(this.apiKey),
      apiKeyPreview: this.apiKey
        ? `${this.apiKey.slice(0, 8)}...${this.apiKey.slice(-4)}`
        : null,
    };
  }
}

export { LLMProvider };
