# 03 — Фабрика моделей и settings

**Цель:** ввести `get_llm(tier)` с выбором провайдера/модели из settings; добавить env-конфиг тиров.
**Зависит от:** `01` (выбор моделей). **Нужен для:** `04`, `05`.

## 3.1 Зависимость

Добавить `langchain-openai` в `pyproject.toml` (источник истины) и синхронизировать `backend/requirements.txt`.
Она покрывает и `openrouter`, и прямые `openai_compat` провайдеры (оба OpenAI-совместимы) — одна зависимость.
> `pip install` ad hoc запрещён конституцией; добавлять через Poetry.

## 3.2 `backend/apps/ai_analysis/model_factory.py` (новый)

```python
def get_llm(tier: str = 'worker', temperature: float = 0.2, **overrides):
    """tier ∈ {'orchestrator','worker'}; возвращает langchain BaseChatModel.
    Провайдер+модель берутся из settings.AI_MODEL_TIERS[tier]; имя модели НИКОГДА не хардкодим."""
```

Поведение по провайдерам (читается из `settings.AI_MODEL_TIERS[tier]`):

- **`openrouter`** (рекомендуемый шлюз):
  ```python
  from langchain_openai import ChatOpenAI
  ChatOpenAI(
      model=cfg['model'],                       # primary, напр. 'deepseek/deepseek-chat-v4'
      api_key=settings.OPENROUTER_API_KEY,
      base_url='https://openrouter.ai/api/v1',
      temperature=temperature,
      default_headers={'X-Title': 'fikr-flow'},
      extra_body={                              # OpenRouter-специфика
          'models': cfg.get('fallbacks', []),   # авто-failover при 429/недоступности
          # опц. 'provider': {'sort': 'throughput'}  или суффикс ':floor'/':nitro'/':free' в model
      },
  )
  ```
- **`openai_compat`** (прямые Groq / DeepSeek / Zhipu — когда нужен нативный free-тариф / меньшая латентность):
  ```python
  ChatOpenAI(model=cfg['model'], api_key=<ключ провайдера>, base_url=cfg['base_url'], temperature=temperature)
  ```
- **`gemini`** (опциональный safety-net, как текущий `_get_llm`):
  ```python
  from langchain_google_genai import ChatGoogleGenerativeAI
  ChatGoogleGenerativeAI(model=cfg['model'], google_api_key=settings.GEMINI_API_KEY,
                         temperature=temperature, convert_system_message_to_human=True)
  ```
- Отсутствует библиотека провайдера или пустой ключ → `ImportError` / graceful fallback на следующий доступный
  тир (по умолчанию — gemini). Имя модели всё равно только из settings.

## 3.3 Рефактор существующего `_get_llm`

В `backend/apps/ai_analysis/langchain_service.py` (строка ~34) `_get_llm` → делегирование:
```python
def _get_llm(temperature: float = 0.2):
    from apps.ai_analysis.model_factory import get_llm
    return get_llm(tier='worker', temperature=temperature)
```
Так `summarise_document`, `chat_with_project`, `generate_task_description`, `analyse_project_with_langchain`
продолжают работать без изменений; по умолчанию `worker`-тир = текущая Gemini-модель → поведение идентично, пока
тиры не переконфигурированы.

## 3.4 Settings — `backend/config/settings/base.py` (после блока Gemini, строка ~185)

```python
# ── Multi-provider AI tiers (имена моделей НЕ хардкодить нигде, кроме settings) ──
OPENROUTER_API_KEY = env('OPENROUTER_API_KEY', default='')
GROQ_API_KEY       = env('GROQ_API_KEY', default='')
DEEPSEEK_API_KEY   = env('DEEPSEEK_API_KEY', default='')
ZHIPU_API_KEY      = env('ZHIPU_API_KEY', default='')

ORCHESTRATOR_PROVIDER  = env('ORCHESTRATOR_PROVIDER', default='gemini')   # safety-net дефолт
ORCHESTRATOR_MODEL     = env('ORCHESTRATOR_MODEL', default=GEMINI_MODEL)
ORCHESTRATOR_FALLBACKS = env.list('ORCHESTRATOR_FALLBACKS', default=[])
WORKER_PROVIDER        = env('WORKER_PROVIDER', default='gemini')
WORKER_MODEL           = env('WORKER_MODEL', default=GEMINI_MODEL)
WORKER_FALLBACKS       = env.list('WORKER_FALLBACKS', default=[])

AI_PROVIDER_BASE_URLS = {
    'groq':     env('GROQ_BASE_URL', default='https://api.groq.com/openai/v1'),
    'deepseek': env('DEEPSEEK_BASE_URL', default='https://api.deepseek.com/v1'),
    'zhipu':    env('ZHIPU_BASE_URL', default='https://open.bigmodel.cn/api/paas/v4'),
}
AI_MODEL_TIERS = {
    'orchestrator': {'provider': ORCHESTRATOR_PROVIDER, 'model': ORCHESTRATOR_MODEL,
                     'fallbacks': ORCHESTRATOR_FALLBACKS},
    'worker':       {'provider': WORKER_PROVIDER, 'model': WORKER_MODEL,
                     'fallbacks': WORKER_FALLBACKS},
}

# Надёжность Celery для фоновых воркеров
CELERY_TASK_ACKS_LATE = True
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
```
> Дефолт тиров — Gemini, чтобы приложение поднималось без новых ключей. Рекомендуемый прод-конфиг — OpenRouter (ниже).

## 3.5 `.env.example` (плейсхолдеры — никогда реальные ключи)

```
# ── Multi-agent model tiers (рекомендуемый стек: OpenRouter-шлюз) ──
ORCHESTRATOR_PROVIDER=openrouter          # openrouter | groq | deepseek | zhipu | gemini
ORCHESTRATOR_MODEL=deepseek/deepseek-chat-v4
ORCHESTRATOR_FALLBACKS=qwen/qwen3-235b,z-ai/glm-4.6,google/gemini-2.5-pro
WORKER_PROVIDER=openrouter
WORKER_MODEL=meta-llama/llama-3.3-70b-instruct:free
WORKER_FALLBACKS=deepseek/deepseek-chat:free,qwen/qwen3-coder:free,z-ai/glm-4.7-flash
# Воркеры вариант B (быстрее): WORKER_PROVIDER=groq, WORKER_MODEL=llama-3.3-70b-versatile

# Ключи (для рекомендуемого стека достаточно ТОЛЬКО OPENROUTER_API_KEY; остальные опц.)
OPENROUTER_API_KEY=your-openrouter-api-key-here
GROQ_API_KEY=your-groq-api-key-here
DEEPSEEK_API_KEY=your-deepseek-api-key-here
ZHIPU_API_KEY=your-zhipu-api-key-here
```

## Критерии готовности

- [ ] `get_llm(tier)` возвращает рабочую модель для `openrouter` / `openai_compat` / `gemini`.
- [ ] `_get_llm` делегирует в фабрику; существующие функции langchain_service работают без регрессий.
- [ ] Settings + `.env.example` добавлены; `langchain-openai` в `pyproject.toml` + `requirements.txt`.
- [ ] `python manage.py check` без ошибок при пустых ключах (graceful fallback).

## Подводные камни

- `env.list(...)` (django-environ) парсит CSV → список; в `.env` запятая без пробелов.
- `extra_body` поддерживается в свежих версиях `langchain-openai`; если версия старая — передать через
  `model_kwargs={'extra_body': {...}}`. Проверить установленную версию.
- Пустой `OPENROUTER_API_KEY` при `provider=openrouter` → фабрика должна падать в graceful fallback, а не 500.
- Не логировать ключи. `print()` запрещён — `logging.getLogger(__name__)`.
