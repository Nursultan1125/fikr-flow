# 01 — Модели и провайдеры

**Цель:** выбрать модели для тиров оркестратор/воркер и провайдера, минимизируя стоимость и привязку к Gemini.
**Зависит от:** `00`. **Влияет на:** `03` (settings/фабрика), `04` (rate-limit стратегия).

## Принцип

Не привязываемся к Gemini. Архитектура мультипровайдерная; основной путь — **шлюз OpenRouter** (один ключ → много
моделей с авто-failover). Gemini остаётся как опциональный safety-net (уже интегрирован, не требует новых ключей).

## ⭐ Рекомендация: OpenRouter как основной шлюз

Вместо 4 отдельных ключей (Groq + DeepSeek + Zhipu + Gemini) — **один** `OPENROUTER_API_KEY`:

- **Один ключ → 400+ моделей** всех провайдеров (DeepSeek, Qwen3, GLM, Llama, Gemini…) через OpenAI-совместимый
  эндпоинт `https://openrouter.ai/api/v1` → drop-in с `ChatOpenAI(base_url=...)`.
- **Авто-failover (`models: [...]`)** — главная фича для free-лимитов: массив моделей, при 429/недоступности первой
  запрос **автоматически** уходит на следующую. Снимает бóльшую часть боли с лимитами без нашего кода ретраев.
- **Роутинг:** суффиксы `:nitro` (быстрее), `:floor` (дешевле), `:free` (бесплатные веса); Auto Router;
  `provider` preferences (`{'sort': 'throughput'}`).
- **Минус:** у OpenRouter ~20 RPM на аккаунт — для тяжёлого параллелизма быстрых воркеров прямой Groq (30 RPM,
  ниже латентность) иногда выгоднее. Поэтому оставляем оба пути.

## Кандидаты по тирам (все OpenAI-совместимы)

| Тир | Назначение | Кандидаты (по приоритету) | Цена / лимиты |
|---|---|---|---|
| **Оркестратор** (сильный, 1–2 вызова) | план + критические моменты + оценка | **DeepSeek V4 Pro** · **Qwen3 235B** · **GLM-5 / GLM-4.6** · *(Gemini 2.5 Pro — опц.)* | DeepSeek Pro ≈ $0.44/$0.87 за 1M (вызовов мало → копейки); Qwen3/GLM имеют free-варианты |
| **Воркеры** (слабый, десятки вызовов) | дробление веток + промты | **Groq `llama-3.3-70b-versatile`** (free, 30 RPM, быстро) · **DeepSeek V4 Flash** ($0.14/$0.28 за 1M, 5M токенов бесплатно, кэш −98%) · **GLM-4.7-Flash** (Zhipu, free) · **Qwen3** (OpenRouter free) · *(Gemini Flash-Lite — опц.)* | в основном free / почти free, высокий throughput |

## Рекомендуемый стек (по умолчанию)

- **Оркестратор:** OpenRouter, primary `deepseek/deepseek-chat-v4`,
  fallback `[qwen/qwen3-235b, z-ai/glm-4.6, google/gemini-2.5-pro]`.
- **Воркеры (вариант A, проще — 1 ключ):** OpenRouter, primary `meta-llama/llama-3.3-70b-instruct:free`,
  fallback `[deepseek/deepseek-chat:free, qwen/qwen3-coder:free, z-ai/glm-4.7-flash]`.
- **Воркеры (вариант B, быстрее):** прямой Groq `llama-3.3-70b-versatile`, OpenRouter как fallback на уровне очереди.
- **Gemini:** опциональный safety-net; не основной.

> Имена моделей в таблице — кандидаты на момент июня 2026. **Точные идентификаторы перед использованием сверить** в
> панели провайдера (модели переименовываются/устаревают). В код имена НЕ хардкодим — только через settings (`03`).

## Лимиты free-тарифов (важно для `04`)

| Провайдер | Лимит (free) | Заметка |
|---|---|---|
| Gemini | ~10 RPM, 1500 запросов/день, Flash/Flash-Lite | Pro с апреля 2026 платный |
| Groq | ~30 RPM, ~1000 запросов/день, низкий TPM | очень быстрый (LPU); RPD — узкое место |
| OpenRouter | ~20 RPM на аккаунт | но `models[]` failover распределяет нагрузку между моделями |
| DeepSeek | 5M токенов бесплатно при регистрации | дальше очень дёшево; кэш −98% |

Три уровня защиты от лимитов (детали в `04`): OpenRouter `models[]` failover → выделенная очередь с низкой
конкуррентностью + `rate_limit` на таск → экспоненциальный backoff+jitter на 429.

## Источники (web-поиск, июнь 2026)

- Gemini — [ai.google.dev/rate-limits](https://ai.google.dev/gemini-api/docs/rate-limits),
  [pecollective free-tier guide](https://pecollective.com/tools/gemini-free-tier-guide/)
- Groq — [GroqDocs rate-limits](https://console.groq.com/docs/rate-limits),
  [tokenmix groq free tier](https://tokenmix.ai/blog/groq-free-tier-limits-2026)
- OpenRouter — [models](https://openrouter.ai/models),
  [model fallbacks](https://openrouter.ai/docs/guides/routing/model-fallbacks),
  [provider routing](https://openrouter.ai/docs/guides/routing/provider-selection),
  [LangChain integration](https://docs.langchain.com/oss/python/integrations/chat/openrouter)
- DeepSeek — [api-docs.deepseek.com/pricing](https://api-docs.deepseek.com/quick_start/pricing)
- Китайские модели — [best Chinese LLM 2026 (BenchLM)](https://benchlm.ai/blog/posts/best-chinese-llm),
  [free-llm-api-resources (GitHub)](https://github.com/cheahjs/free-llm-api-resources)

## Критерии готовности (решения)

- [ ] Выбран провайдер по умолчанию для каждого тира и записан в `.env.example` (см. `03`).
- [ ] Сверены актуальные идентификаторы моделей в панели провайдера.
- [ ] Заведён `OPENROUTER_API_KEY` (и/или ключи прямых провайдеров).
