"""
LangChain-based service for token-efficient AI operations.

Why LangChain instead of raw Gemini API:
─────────────────────────────────────────
Raw approach:  send ALL documents every time  → 50-100k tokens/request  → expensive
LangChain RAG: chunk → summarize → cache → send summaries only → 2-5k tokens/request

Strategy:
1. RecursiveCharacterTextSplitter — chunk large docs into ~1000-char pieces
2. load_summarize_chain (map_reduce) — each chunk summarised independently,
   then combined; only ONE LLM call for the final reduce step if chunks fit
3. Summaries are cached in DB (ProjectDocument.summary / AudioFile.meeting_summary)
4. ConversationBufferWindowMemory — chat only keeps last N messages, not full history
5. ChatPromptTemplate — clean, reusable prompt templates with typed variables

No extra paid API keys required — uses the same GEMINI_API_KEY already in .env
"""

import logging
from typing import Optional
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

# ── Token budget constants (chars ≈ tokens × 4) ───────────────────────────────
CHUNK_SIZE = 1000          # chars per chunk
CHUNK_OVERLAP = 100        # overlap between chunks
MAX_SUMMARY_CHARS = 600    # target length of each document summary
CACHE_TTL = 3600 * 24      # 24h cache TTL for summaries


def _get_llm(temperature: float = 0.2):
    """Return a LangChain Gemini LLM instance."""
    from langchain_google_genai import ChatGoogleGenerativeAI
    return ChatGoogleGenerativeAI(
        model=settings.GEMINI_MODEL,
        google_api_key=settings.GEMINI_API_KEY,
        temperature=temperature,
        convert_system_message_to_human=True,
    )


def _get_splitter():
    from langchain.text_splitter import RecursiveCharacterTextSplitter
    return RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        separators=['\n\n', '\n', '. ', ' ', ''],
    )


# ── 1. Document summarisation (manual MapReduce via direct LLM calls) ─────────

def summarise_document(text: str, title: str = '', language: str = 'ru',
                       cache_key: str = '') -> str:
    """
    Summarise a document with a manual map-reduce approach.

    Avoids load_summarize_chain / LLMChain (deprecated in LangChain >= 0.2,
    their input_variables detection is broken with Pydantic v2).

    Strategy:
    • Map  — each chunk summarised with a direct LLM call (SystemMessage/HumanMessage)
    • Reduce — chunk summaries merged in one final call
    • Cache — Redis (24h) + DB field to avoid re-spending tokens
    """
    if not text or not text.strip():
        return ''

    if cache_key:
        cached = cache.get(f'doc_summary:{cache_key}')
        if cached:
            logger.debug(f"Cache HIT for document summary: {cache_key}")
            return cached

    # Short text — single call
    if len(text) <= CHUNK_SIZE * 2:
        return _summarise_short(text, title, language, cache_key)

    try:
        from langchain_core.messages import SystemMessage, HumanMessage

        lang_instruction = (
            'Отвечай на русском языке.' if language == 'ru' else 'Respond in English.'
        )
        llm = _get_llm()
        splitter = _get_splitter()
        chunks = splitter.split_text(text)
        logger.info(f"Summarising '{title}': {len(chunks)} chunks → manual map_reduce")

        # ── Map phase: summarise each chunk independently ──────────────────────
        chunk_summaries = []
        for i, chunk in enumerate(chunks):
            try:
                resp = llm.invoke([
                    SystemMessage(content=(
                        f"{lang_instruction}\n"
                        "Ты — технический аналитик. Кратко (не более 80 слов) изложи "
                        "ключевые требования и задачи из фрагмента документа."
                    )),
                    HumanMessage(content=chunk),
                ])
                chunk_summaries.append(resp.content.strip())
            except Exception as e:
                logger.warning(f"Chunk {i} summarisation failed: {e}")
                chunk_summaries.append(chunk[:200])  # fallback: first 200 chars

        # ── Reduce phase: merge all chunk summaries ────────────────────────────
        combined = '\n\n'.join(chunk_summaries)
        resp = llm.invoke([
            SystemMessage(content=(
                f"{lang_instruction}\n"
                f"Ты анализируешь документ: «{title or 'Технические требования'}».\n"
                "Объедини краткие изложения фрагментов в единое структурированное резюме "
                f"(не более {MAX_SUMMARY_CHARS // 4} слов). "
                "Выдели: цель документа, ключевые функциональные требования, "
                "ограничения, технологии (если указаны)."
            )),
            HumanMessage(content=combined),
        ])
        summary = resp.content.strip()[:MAX_SUMMARY_CHARS * 2]

        if cache_key:
            cache.set(f'doc_summary:{cache_key}', summary, CACHE_TTL)

        return summary

    except Exception as e:
        logger.error(f"LangChain summarisation error: {e}")
        return text[:MAX_SUMMARY_CHARS]


def _summarise_short(text: str, title: str, language: str, cache_key: str) -> str:
    """Single-call summarisation for short texts."""
    try:
        from langchain_core.messages import SystemMessage, HumanMessage

        lang_instruction = (
            'Отвечай на русском языке.' if language == 'ru' else 'Respond in English.'
        )
        resp = _get_llm().invoke([
            SystemMessage(content=(
                f"{lang_instruction}\n"
                f"Кратко изложи суть документа «{title or 'документ'}» "
                f"(не более {MAX_SUMMARY_CHARS // 4} слов)."
            )),
            HumanMessage(content=text),
        ])
        summary = resp.content.strip()

        if cache_key:
            cache.set(f'doc_summary:{cache_key}', summary, CACHE_TTL)
        return summary

    except Exception as e:
        logger.error(f"Short summarisation error: {e}")
        return text[:MAX_SUMMARY_CHARS]


# ── 2. Project-level context aggregation ──────────────────────────────────────

def build_optimised_context(project, language: str = 'ru') -> str:
    """
    Build a token-efficient context for a project.

    For each source:
    - If summary is cached/stored → use summary (~600 chars)
    - If text is short (<2k chars) → use as-is
    - If text is long → summarise with LangChain, cache result

    Typical result: 3-8k chars regardless of how many/large the documents are.
    """
    sections = []

    # 1. Basic project info (always small)
    sections.append(f"# Проект: {project.name}\n{project.description}")

    if project.technical_spec:
        spec = project.technical_spec
        if len(spec) > 3000:
            spec = spec[:3000] + '\n[...обрезано для экономии токенов...]'
        sections.append(f"## Техническое задание\n{spec}")

    # 2. Spec documents (uploaded directly to project, no async processing)
    try:
        for doc in project.spec_documents.exclude(extracted_text='').order_by('created_at'):
            text = doc.extracted_text
            ck = f'spec_{doc.id}'
            if len(text) <= CHUNK_SIZE * 2:
                sections.append(f"## Документ: {doc.original_filename}\n{text[:3000]}")
            else:
                summary = cache.get(f'doc_summary:{ck}') or summarise_document(
                    text=text,
                    title=doc.original_filename,
                    language=language,
                    cache_key=ck,
                )
                if summary:
                    sections.append(f"## Документ (резюме): {doc.original_filename}\n{summary}")
    except Exception as e:
        logger.warning(f"Context: spec_documents error: {e}")

    # 3. Project documents — use stored summary or generate
    try:
        docs = project.documents.filter(
            processing_status='completed'
        ).exclude(extracted_text='').order_by('created_at')

        for doc in docs:
            # Try stored summary first (DB cache — zero tokens)
            summary = getattr(doc, 'summary', '') or ''
            if not summary and doc.extracted_text:
                ck = f'doc_{doc.id}'
                summary = summarise_document(
                    text=doc.extracted_text,
                    title=doc.title or doc.original_filename,
                    language=language,
                    cache_key=ck,
                )
                # Persist to DB to avoid future LLM calls
                try:
                    doc.summary = summary
                    doc.save(update_fields=['summary'])
                except Exception:
                    pass

            if summary:
                sections.append(
                    f"## Документ: {doc.title or doc.original_filename}\n{summary}"
                )
    except Exception as e:
        logger.warning(f"Context: documents error: {e}")

    # 4. Audio transcripts — summarised similarly
    try:
        audio_files = project.audio_files.filter(
            processing_status__in=['transcribed', 'completed']
        ).exclude(transcript='').order_by('created_at')

        for af in audio_files:
            transcript = af.transcript or ''
            if len(transcript) <= 2000:
                sections.append(
                    f"## Транскрипция: {af.meeting_title or af.original_filename}\n{transcript}"
                )
            else:
                ck = f'audio_{af.id}'
                summary = cache.get(f'doc_summary:{ck}')
                if not summary:
                    summary = summarise_document(
                        text=transcript,
                        title=af.meeting_title or af.original_filename,
                        language=language,
                        cache_key=ck,
                    )
                sections.append(
                    f"## Транскрипция (резюме): {af.meeting_title or af.original_filename}\n{summary}"
                )
    except Exception as e:
        logger.warning(f"Context: audio error: {e}")

    # 4. Tasks summary (brief)
    try:
        tasks = list(project.tasks.filter(included_in_estimate=True)[:30])
        if tasks:
            lines = [
                f"- [{t.task_type}] {t.title} ({t.estimated_hours}h, {t.priority})"
                for t in tasks
            ]
            sections.append("## Задачи\n" + '\n'.join(lines))
    except Exception as e:
        logger.warning(f"Context: tasks error: {e}")

    # 5. Latest completed AI analysis — key numbers and conclusions
    try:
        analysis = (
            project.analyses
            .filter(status='completed')
            .order_by('-created_at')
            .first()
        )
        if analysis:
            a = analysis
            lines = [f"## Анализ проекта (AI, {a.created_at.strftime('%d.%m.%Y')})"]

            if getattr(a, 'executive_summary', ''):
                lines.append(f"**Резюме:** {a.executive_summary}")

            lines.append(
                f"**Сложность:** {a.overall_complexity}/10 — {a.complexity_explanation or ''}"
            )
            lines.append(
                f"**Оценка часов:** {a.total_hours_min}–{a.total_hours_max} ч"
            )
            if a.price_min or a.price_max:
                lines.append(
                    f"**Стоимость:** ${a.price_min:,.0f}–${a.price_max:,.0f} {project.currency}"
                )
            if a.timeline_days_min or a.timeline_days_max:
                lines.append(
                    f"**Срок:** {a.timeline_days_min}–{a.timeline_days_max} дней"
                )

            # Team composition
            if a.team_composition:
                team_lines = [
                    f"  • {m.get('role','?')} × {m.get('count',1)} ({m.get('seniority','mid')},"
                    f" {m.get('hours',0)}ч, ${m.get('rate_per_hour',0)}/ч)"
                    for m in (a.team_composition or [])[:6]
                ]
                lines.append("**Команда:**\n" + '\n'.join(team_lines))

            # Recommended stack
            if a.recommended_stack:
                lines.append("**Стек:** " + ', '.join(a.recommended_stack[:12]))

            # Risks (only high/medium)
            risks = [r for r in (a.risks or []) if r.get('level') in ('high', 'medium')]
            if risks:
                risk_lines = [
                    f"  • [{r['level'].upper()}] {r.get('description','')} → {r.get('mitigation','')}"
                    for r in risks[:5]
                ]
                lines.append("**Риски:**\n" + '\n'.join(risk_lines))

            # Recommendations
            if a.recommendations:
                rec_lines = [f"  • {r}" for r in a.recommendations[:5]]
                lines.append("**Рекомендации:**\n" + '\n'.join(rec_lines))

            # Hours breakdown
            if a.hours_breakdown:
                hb = a.hours_breakdown
                breakdown_str = ', '.join(f"{k}: {v}ч" for k, v in hb.items() if v)
                lines.append(f"**Разбивка часов:** {breakdown_str}")

            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Context: analysis error: {e}")

    context = '\n\n'.join(sections)
    logger.info(
        f"Optimised context for project {project.id}: "
        f"{len(context)} chars (vs full text could be 100k+)"
    )
    return context


# ── 3. Full context (no summarisation) — used for chat ────────────────────────

def build_full_context(project) -> str:
    """
    Build a COMPLETE context for chat — no summarisation, all fields, all texts.

    Gemini 2.0 Flash has 1M token context → we can safely send 200k chars.
    This gives the AI assistant full knowledge of everything in the project.
    """
    sections = []

    # ── 1. Project core info ──────────────────────────────────────────────────
    p = project
    lang = getattr(p, 'preferred_language', 'ru') or 'ru'
    rate = getattr(p, 'developer_rate', None)
    rates_by_role = getattr(p, 'hourly_rates_by_role', {}) or {}

    core_lines = [
        f"# ПРОЕКТ: {p.name}",
        f"ID: {p.id}",
        f"Статус: {p.status}",
        f"Приоритет: {p.priority}",
        f"Язык: {lang}",
        f"Описание: {p.description or '—'}",
    ]
    if p.start_date:
        core_lines.append(f"Дата начала: {p.start_date}")
    if p.end_date:
        core_lines.append(f"Дата окончания: {p.end_date}")
    if p.budget_min or p.budget_max:
        core_lines.append(f"Бюджет: {p.budget_min or 0}–{p.budget_max or 0} {p.currency}")
    if rate:
        core_lines.append(f"Ставка разработчика: ${rate}/ч")
    if rates_by_role:
        roles_str = ', '.join(f"{k}: ${v}/ч" for k, v in rates_by_role.items())
        core_lines.append(f"Ставки по ролям: {roles_str}")
    if getattr(p, 'tech_stack', None):
        core_lines.append(f"Технологический стек: {', '.join(p.tech_stack)}")
    core_lines.append(
        f"Частичная реализация: {'да' if p.is_partially_implemented else 'нет'}"
    )
    core_lines.append(f"Создан: {p.created_at.strftime('%d.%m.%Y %H:%M')}")
    core_lines.append(f"Обновлён: {p.updated_at.strftime('%d.%m.%Y %H:%M')}")
    sections.append('\n'.join(core_lines))

    # ── 2. Technical spec (full) ──────────────────────────────────────────────
    if p.technical_spec:
        sections.append(f"## ТЕХНИЧЕСКОЕ ЗАДАНИЕ\n{p.technical_spec}")

    # ── 3. Project members ────────────────────────────────────────────────────
    try:
        members = list(p.members.select_related('user').all())
        if members:
            lines = [f"## КОМАНДА ПРОЕКТА"]
            lines.append(
                f"Владелец: {p.owner.get_full_name() or p.owner.email}"
                f" ({p.owner.email})"
            )
            for m in members:
                u = m.user
                name = u.get_full_name() or u.username
                hs = f", ставка ${u.hourly_rate}/ч" if getattr(u, 'hourly_rate', None) else ''
                skills = f", навыки: {', '.join(u.skills)}" if getattr(u, 'skills', None) else ''
                lines.append(
                    f"  • {name} ({u.email}) — роль: {m.role}{hs}{skills}"
                    f", вступил: {m.joined_at.strftime('%d.%m.%Y')}"
                )
            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Full context: members error: {e}")

    # ── 4. Documents — full extracted text ────────────────────────────────────
    try:
        docs = p.documents.order_by('created_at')
        for doc in docs:
            lines = [
                f"## ДОКУМЕНТ: {doc.title or doc.original_filename}",
                f"Тип: {doc.document_type}, Размер: {doc.file_size_bytes or '?'} байт",
                f"Страниц: {doc.page_count or '?'}, Слов: {doc.word_count or '?'}",
                f"Статус обработки: {doc.processing_status}",
                f"Загружен: {doc.created_at.strftime('%d.%m.%Y %H:%M')}",
            ]
            if doc.description:
                lines.append(f"Описание: {doc.description}")
            if doc.extracted_text:
                lines.append(f"\nСОДЕРЖИМОЕ:\n{doc.extracted_text}")
            elif doc.summary:
                lines.append(f"\nРЕЗЮМЕ:\n{doc.summary}")
            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Full context: documents error: {e}")

    # ── 5. Audio files — full transcripts ─────────────────────────────────────
    try:
        audio_files = p.audio_files.order_by('created_at')
        for af in audio_files:
            lines = [
                f"## АУДИО: {af.meeting_title or af.original_filename}",
                f"Статус: {af.processing_status}",
                f"Движок транскрипции: {af.transcription_engine or '?'}",
                f"Язык: {af.detected_language or '?'}",
                f"Длительность: {af.duration_seconds or '?'} сек",
                f"Загружен: {af.created_at.strftime('%d.%m.%Y %H:%M')}",
            ]
            if af.transcript:
                lines.append(f"\nТРАНСКРИПЦИЯ:\n{af.transcript}")
            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Full context: audio error: {e}")

    # ── 6. Epics + Tasks + Subtasks (full) ────────────────────────────────────
    try:
        epics = list(
            p.epics.prefetch_related('tasks__subtasks').order_by('order')
        )
        if epics:
            lines = ["## ЭПИКИ И ЗАДАЧИ"]
            for epic in epics:
                lines.append(
                    f"\n### Эпик: {epic.title}"
                    f" (статус: {epic.status}, сложность: {epic.complexity_score}/10,"
                    f" оценка: {epic.estimated_hours}ч)"
                )
                if epic.description:
                    lines.append(f"   Описание: {epic.description}")
                if epic.start_date or epic.end_date:
                    lines.append(
                        f"   Даты: {epic.start_date or '?'} → {epic.end_date or '?'}"
                    )
                for task in epic.tasks.order_by('order'):
                    _append_task_lines(lines, task, indent='   ')
            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Full context: epics error: {e}")

    # Tasks without epic
    try:
        orphan_tasks = list(
            p.tasks.filter(epic__isnull=True)
            .prefetch_related('subtasks')
            .order_by('order')
        )
        if orphan_tasks:
            lines = ["## ЗАДАЧИ (без эпика)"]
            for task in orphan_tasks:
                _append_task_lines(lines, task, indent='')
            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Full context: orphan tasks error: {e}")

    # ── 7. AI Analysis — ALL fields ───────────────────────────────────────────
    try:
        analyses = list(
            p.analyses.filter(status='completed').order_by('-created_at')[:3]
        )
        for a in analyses:
            lines = [
                f"## AI АНАЛИЗ от {a.created_at.strftime('%d.%m.%Y %H:%M')}",
                f"Статус: {a.status}",
            ]
            if getattr(a, 'executive_summary', ''):
                lines.append(f"\nРЕЗЮМЕ ДЛЯ ЗАКАЗЧИКА:\n{a.executive_summary}")
            lines.append(
                f"\nСЛОЖНОСТЬ: {a.overall_complexity}/10 — {a.complexity_explanation or ''}"
            )
            if a.complexity_breakdown:
                cb = a.complexity_breakdown
                lines.append(
                    f"Разбивка сложности: frontend={cb.get('frontend','?')}, "
                    f"backend={cb.get('backend','?')}, "
                    f"database={cb.get('database','?')}, "
                    f"devops={cb.get('devops','?')}, "
                    f"integrations={cb.get('integrations','?')}"
                )
            lines.append(
                f"\nОЦЕНКА ВРЕМЕНИ: {a.total_hours_min}–{a.total_hours_max} часов"
            )
            if a.hours_breakdown:
                hb = a.hours_breakdown
                lines.append(
                    "Разбивка: " + ', '.join(f"{k}: {v}ч" for k, v in hb.items() if v)
                )
            if a.price_min is not None:
                lines.append(
                    f"\nСТОИМОСТЬ: ${a.price_min:,.0f}–${a.price_max:,.0f} {p.currency}"
                )
            if a.price_breakdown:
                pb = a.price_breakdown
                lines.append(
                    "Разбивка: " + ', '.join(
                        f"{k}: ${v:,.0f}" for k, v in pb.items() if v
                    )
                )
            lines.append(
                f"\nСРОКИ: {a.timeline_days_min}–{a.timeline_days_max} дней"
            )
            if a.timeline_breakdown:
                tb = a.timeline_breakdown
                lines.append(
                    "Разбивка: " + ', '.join(f"{k}: {v}" for k, v in tb.items() if v)
                )
            lines.append(
                f"\nКОМАНДА ({a.recommended_team_size_min}–{a.recommended_team_size_max} чел.):"
            )
            for m in (a.team_composition or []):
                lines.append(
                    f"  • {m.get('role','?')} × {m.get('count',1)}"
                    f" ({m.get('seniority','?')}, {m.get('hours',0)}ч,"
                    f" ${m.get('rate_per_hour',0)}/ч)"
                )
            if a.recommended_stack:
                lines.append(f"\nРЕКОМЕНДУЕМЫЙ СТЕК: {', '.join(a.recommended_stack)}")
            if a.suggested_milestones:
                lines.append("\nМАЙЛСТОУНЫ:")
                for ms in a.suggested_milestones:
                    deliverables = '; '.join(ms.get('deliverables', []))
                    lines.append(
                        f"  • Неделя {ms.get('week','?')}: {ms.get('title','?')}"
                        f" → {deliverables}"
                    )
            if a.risks:
                lines.append("\nРИСКИ:")
                for r in a.risks:
                    lines.append(
                        f"  • [{r.get('level','?').upper()}] {r.get('description','')}"
                        f" → Митигация: {r.get('mitigation','')}"
                    )
            if a.recommendations:
                lines.append("\nРЕКОМЕНДАЦИИ:")
                for rec in a.recommendations:
                    lines.append(f"  • {rec}")
            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Full context: analysis error: {e}")

    # ── 8. Contracts ──────────────────────────────────────────────────────────
    try:
        contracts = list(p.contracts.order_by('-created_at')[:2])
        for c in contracts:
            lines = [
                f"## ДОГОВОР (статус: {c.status})",
                f"Клиент: {c.client_name}",
                f"Разработчик: {c.developer_name}",
                f"Создан: {c.created_at.strftime('%d.%m.%Y')}",
            ]
            if c.signed_at:
                lines.append(f"Подписан: {c.signed_at.strftime('%d.%m.%Y %H:%M')}")
            if c.content:
                lines.append(f"\nСОДЕРЖАНИЕ ДОГОВОРА:\n{c.content}")
            sections.append('\n'.join(lines))
    except Exception as e:
        logger.warning(f"Full context: contracts error: {e}")

    full = '\n\n---\n\n'.join(sections)
    logger.info(
        f"Full context for project {project.id}: {len(full)} chars"
    )
    return full


def _append_task_lines(lines: list, task, indent: str = '') -> None:
    """Helper: append full task info to a lines list."""
    status_icon = '✓' if task.status == 'done' else '○'
    lines.append(
        f"\n{indent}{status_icon} ЗАДАЧА: {task.title}"
        f" [id:{task.id}]"
    )
    lines.append(
        f"{indent}  Тип: {task.task_type} | Статус: {task.status}"
        f" | Приоритет: {task.priority} | Сложность: {task.complexity_score}/10"
    )
    lines.append(
        f"{indent}  Оценка: {task.estimated_hours}ч"
        f" | В смете: {'да' if task.included_in_estimate else 'нет'}"
    )
    if task.required_role:
        lines.append(f"{indent}  Роль: {task.required_role}")
    if task.required_stack:
        lines.append(f"{indent}  Стек: {', '.join(task.required_stack)}")
    if task.assigned_to:
        u = task.assigned_to
        lines.append(
            f"{indent}  Назначен: {u.get_full_name() or u.email}"
        )
    if task.start_date or task.due_date:
        lines.append(
            f"{indent}  Даты: {task.start_date or '?'} → {task.due_date or '?'}"
        )
    if task.description:
        lines.append(f"{indent}  Описание: {task.description}")
    tech_desc = getattr(task, 'technical_description', '')
    desc_status = getattr(task, 'description_status', 'idle')
    if tech_desc:
        lines.append(f"{indent}  📋 ТЕХНИЧЕСКАЯ СПЕЦИФИКАЦИЯ:\n{tech_desc}")
    elif desc_status in ('idle', 'failed'):
        pass  # no spec generated yet — skip silently
    try:
        subtasks = list(task.subtasks.all())
        if subtasks:
            lines.append(f"{indent}  Подзадачи ({len(subtasks)}):")
            for st in subtasks:
                done = '✓' if st.status == 'done' else '○'
                lines.append(
                    f"{indent}    {done} {st.title}"
                    f" ({st.estimated_hours}ч, {st.status})"
                    + (f": {st.description}" if st.description else '')
                )
    except Exception:
        pass
    lines.append(
        f"{indent}  Создана: {task.created_at.strftime('%d.%m.%Y %H:%M')}"
    )


# ── 3a. Chat with ConversationBufferWindowMemory ───────────────────────────────

# In-process memory store {project_id: ConversationBufferWindowMemory}
# For production with multiple workers → store in Redis via RedisChatMessageHistory
_chat_memories: dict = {}


def get_chat_memory(project_id: str, window_k: int = 10):
    """Return (or create) a sliding-window conversation memory for a project."""
    from langchain.memory import ConversationBufferWindowMemory
    key = str(project_id)
    if key not in _chat_memories:
        _chat_memories[key] = ConversationBufferWindowMemory(
            k=window_k,
            return_messages=True,
            memory_key='chat_history',
            human_prefix='User',
            ai_prefix='Assistant',
        )
    return _chat_memories[key]


def clear_chat_memory(project_id: str):
    _chat_memories.pop(str(project_id), None)


def chat_with_project(
    project,
    user_message: str,
    db_history: str = '',
    language: str = 'ru',
) -> str:
    """
    Conversation with full project context + sliding-window memory (last K=10 turns).

    Uses build_full_context() — NO summarisation, ALL fields, ALL texts.
    Gemini 2.0 Flash supports 1M token context → safe to send everything.
    """
    from langchain_core.messages import SystemMessage, HumanMessage, AIMessage

    lang_instruction = (
        'Отвечай ТОЛЬКО на русском языке.' if language == 'ru'
        else 'Respond ONLY in English.'
    )

    # Full context — every field, every document, every task, every analysis
    context = build_full_context(project)

    system_content = (
        f"{lang_instruction}\n\n"
        "Ты — AI-ассистент по управлению проектами с полным доступом к проекту.\n"
        "Тебе доступны ВСЕ данные: описание, ТЗ, документы (полный текст), "
        "транскрипции встреч, все задачи и подзадачи с описаниями, "
        "технические спецификации задач (бизнес-аналитика, архитектура, план реализации, "
        "KPI, риски, Action Plan — если были сгенерированы), "
        "AI-анализ (сложность, оценки часов, стоимость, риски, рекомендации), "
        "договоры, команда.\n"
        "При ответе ОБЯЗАТЕЛЬНО используй техническую спецификацию задач (раздел "
        "'ТЕХНИЧЕСКАЯ СПЕЦИФИКАЦИЯ'), если она есть — там детальная бизнес-аналитика, "
        "архитектурные решения, KPI, риски и пошаговый план реализации.\n"
        "Отвечай конкретно, ссылайся на реальные данные из контекста.\n\n"
        f"{'=' * 60}\n"
        f"ПОЛНЫЙ КОНТЕКСТ ПРОЕКТА\n"
        f"{'=' * 60}\n\n"
        f"{context}"
    )

    try:
        # Load / get sliding-window memory
        memory = get_chat_memory(str(project.id))

        # Seed memory from DB on first call (memory.buffer is empty list initially)
        if db_history and len(memory.chat_memory.messages) == 0:
            for line in db_history.strip().split('\n'):
                if line.startswith('USER: '):
                    memory.chat_memory.add_user_message(line[6:])
                elif line.startswith('ASSISTANT: '):
                    memory.chat_memory.add_ai_message(line[11:])

        # Build message list: system + history window + new user message
        history_msgs = memory.load_memory_variables({}).get('chat_history', [])
        messages = [SystemMessage(content=system_content)] + history_msgs + [
            HumanMessage(content=user_message)
        ]

        response = _get_llm(temperature=0.3).invoke(messages)
        reply = response.content

        # Persist to sliding-window memory
        memory.save_context({'input': user_message}, {'output': reply})

        return reply

    except Exception as e:
        logger.error(f"LangChain chat error: {e}")
        raise


# ── 4. Analysis using LangChain chains ────────────────────────────────────────

def analyse_project_with_langchain(project, language: str = 'ru') -> dict:
    """
    Full project analysis via LangChain.

    Uses optimised context (summaries) → typical input is ~5k tokens
    instead of 50-100k with raw approach.

    NOTE: messages are passed as SystemMessage/HumanMessage objects directly —
    NOT via ChatPromptTemplate — because the content is already fully built
    with f-strings and may contain JSON braces that LangChain would misinterpret
    as template variables.
    """
    from langchain_core.messages import SystemMessage, HumanMessage
    import json

    lang_instruction = (
        'Отвечай ТОЛЬКО на русском языке.' if language == 'ru'
        else 'Respond ONLY in English.'
    )

    context = build_optimised_context(project, language=language)
    rate = float(getattr(project, 'developer_rate', 0) or 0)
    rates_by_role = getattr(project, 'hourly_rates_by_role', {}) or {}
    hourly_rates_str = (
        f"default={rate}, by role={rates_by_role}"
        if rate or rates_by_role else 'not specified'
    )

    system_content = (
        f"{lang_instruction}\n"
        "Ты — опытный технический менеджер проектов (15+ лет). "
        "У тебя есть доступ к:\n"
        "• резюме всех загруженных документов проекта\n"
        "• транскрипциям встреч\n"
        "• существующим задачам\n"
        "Используй ВСЕ эти данные для точного анализа.\n\n"
        f"КОНТЕКСТ ПРОЕКТА:\n{context}\n\n"
        f"Ставки разработчиков: {hourly_rates_str}"
    )

    human_content = (
        "Проведи полный анализ проекта. ВЕРНИ ТОЛЬКО ВАЛИДНЫЙ JSON без markdown:\n"
        "{\n"
        '  "overall_complexity": <1-10>,\n'
        '  "complexity_explanation": "<объяснение>",\n'
        '  "complexity_breakdown": {"frontend":<1-10>,"backend":<1-10>,"database":<1-10>,"devops":<1-10>,"integrations":<1-10>},\n'
        '  "total_hours_min": <число>,\n'
        '  "total_hours_max": <число>,\n'
        '  "hours_breakdown": {"planning":<ч>,"design":<ч>,"frontend":<ч>,"backend":<ч>,"testing":<ч>,"deployment":<ч>},\n'
        '  "recommended_team_size_min": <целое>,\n'
        '  "recommended_team_size_max": <целое>,\n'
        '  "team_composition": [{"role":"<роль>","count":<целое>,"seniority":"<junior|mid|senior>","hours":<ч>,"rate_per_hour":<usd>}],\n'
        '  "recommended_stack": ["<технология>"],\n'
        '  "price_min": <usd>,\n'
        '  "price_max": <usd>,\n'
        '  "price_breakdown": {"development":<usd>,"design":<usd>,"testing":<usd>,"project_management":<usd>,"deployment_setup":<usd>},\n'
        '  "timeline_days_min": <целое>,\n'
        '  "timeline_days_max": <целое>,\n'
        '  "timeline_breakdown": {"discovery_design":"<N нед>","development_sprint_1":"<N нед>","development_sprint_2":"<N нед>","testing_qa":"<N нед>","deployment_launch":"<N дней>"},\n'
        '  "suggested_milestones": [{"title":"<название>","week":<номер>,"deliverables":["<элемент>"]}],\n'
        '  "epics": [{"title":"<эпик>","description":"<описание>","estimated_hours":<ч>,"complexity":<1-10>,"tasks":[{"title":"<задача>","description":"<подробное описание>","task_type":"<feature|bug|improvement|research|design|devops|documentation>","estimated_hours":<ч>,"complexity":<1-10>,"priority":"<low|medium|high|critical>","required_stack":["<тех>"],"required_role":"<роль>","subtasks":[{"title":"<подзадача>","estimated_hours":<ч>}]}]}],\n'
        '  "risks": [{"level":"<low|medium|high>","description":"<риск>","mitigation":"<решение>"}],\n'
        '  "recommendations": ["<рекомендация>"],\n'
        '  "executive_summary": "<краткое резюме для заказчика>"\n'
        "}"
    )

    try:
        llm = _get_llm(temperature=0.1)
        response = llm.invoke([
            SystemMessage(content=system_content),
            HumanMessage(content=human_content),
        ])
        raw = _clean_json(response.content)
        data = json.loads(raw)
        return {'success': True, 'data': data}

    except json.JSONDecodeError as e:
        logger.error(f"JSON parse error in analysis: {e}")
        return {'success': False, 'error': f'JSON parse error: {e}'}
    except Exception as e:
        logger.error(f"LangChain analysis error: {e}")
        return {'success': False, 'error': str(e)}


# ── 5. TZ generation via LangChain ────────────────────────────────────────────

def generate_tz_with_langchain(project, language: str = 'ru') -> dict:
    """Generate professional Technical Specification using LangChain.
    Uses SystemMessage/HumanMessage directly to avoid template-variable clashes."""
    from langchain_core.messages import SystemMessage, HumanMessage

    lang_instruction = (
        'Отвечай ТОЛЬКО на русском языке.' if language == 'ru'
        else 'Respond ONLY in English.'
    )
    context = build_optimised_context(project, language=language)

    try:
        epics = list(project.epics.prefetch_related('tasks').all())
        tasks_lines = []
        for epic in epics:
            tasks_lines.append(f"\n### {epic.title}")
            for task in epic.tasks.all():
                tasks_lines.append(f"  - {task.title} ({task.estimated_hours}ч)")
        tasks_summary = '\n'.join(tasks_lines) or 'Задачи ещё не определены.'
    except Exception:
        tasks_summary = 'Задачи ещё не определены.'

    human_content = (
        "Создай профессиональное Техническое Задание по ГОСТ 34.602-89 для проекта.\n\n"
        f"КОНТЕКСТ ПРОЕКТА:\n{context}\n\n"
        f"ЗАДАЧИ:\n{tasks_summary}\n\n"
        "Создай полноценный документ ТЗ в формате Markdown со структурой:\n"
        f"# ТЕХНИЧЕСКОЕ ЗАДАНИЕ на разработку «{project.name}»\n\n"
        "## 1. Общие сведения\n"
        "## 2. Назначение и цели системы\n"
        "## 3. Характеристика объекта автоматизации\n"
        "## 4. Требования к системе\n"
        "### 4.1 Функциональные требования (детально по модулям)\n"
        "### 4.2 Нефункциональные требования (производительность, безопасность, масштабируемость)\n"
        "### 4.3 Требования к интерфейсу\n"
        "### 4.4 Требования к данным\n"
        "## 5. Состав и содержание работ\n"
        "### 5.1 Этапы разработки\n"
        "### 5.2 Перечень задач\n"
        "## 6. Технический стек и архитектура\n"
        "## 7. Порядок контроля и приёмки\n"
        "## 8. Требования к документации"
    )

    try:
        response = _get_llm(temperature=0.2).invoke([
            SystemMessage(content=f"{lang_instruction}\nТы — опытный технический аналитик и системный архитектор."),
            HumanMessage(content=human_content),
        ])
        return {'success': True, 'content': response.content}
    except Exception as e:
        logger.error(f"TZ generation error: {e}")
        return {'success': False, 'error': str(e)}


# ── 6. Split task to subtasks ──────────────────────────────────────────────────

def split_task_with_langchain(task_title: str, task_description: str,
                               estimated_hours: float, language: str = 'ru',
                               count: int = 5) -> dict:
    """Split a task into `count` subtasks. Uses SystemMessage/HumanMessage directly
    to avoid ChatPromptTemplate misinterpreting JSON braces as variables."""
    from langchain_core.messages import SystemMessage, HumanMessage
    import json

    count = max(2, min(count, 20))  # clamp to reasonable range
    lang_instruction = (
        'Отвечай ТОЛЬКО на русском языке.' if language == 'ru'
        else 'Respond ONLY in English.'
    )

    human_content = (
        "Разбей задачу на конкретные подзадачи.\n\n"
        f"ЗАДАЧА: {task_title}\n"
        f"ОПИСАНИЕ: {task_description or 'Нет описания'}\n"
        f"ОЦЕНКА: {estimated_hours}ч\n\n"
        f"Создай РОВНО {count} подзадач — не больше, не меньше. "
        "Равномерно распредели часы между подзадачами (сумма должна равняться общей оценке).\n"
        'ВЕРНИ ТОЛЬКО ВАЛИДНЫЙ JSON без markdown:\n'
        '{\n'
        '  "subtasks": [\n'
        '    {"title": "<название>", "description": "<что конкретно сделать>", "estimated_hours": <число>}\n'
        '  ]\n'
        '}'
    )

    try:
        response = _get_llm(temperature=0.1).invoke([
            SystemMessage(content=f"{lang_instruction}\nТы — опытный software architect."),
            HumanMessage(content=human_content),
        ])
        raw = _clean_json(response.content)
        data = json.loads(raw)
        return {'success': True, 'subtasks': data.get('subtasks', [])}
    except json.JSONDecodeError as e:
        logger.error(f"Split task JSON error: {e}")
        return {'success': False, 'error': str(e)}
    except Exception as e:
        logger.error(f"Split task error: {e}")
        return {'success': False, 'error': str(e)}


# ── 7. Multi-step task technical description ──────────────────────────────────

def generate_task_description(task, project, language: str = 'ru') -> dict:
    """
    Generate a detailed technical description for a task using 3 sequential LLM calls.

    Each call corresponds to the user's template structure:
      Step 1 — Sections 1 (Бизнес-аналитика): problem, KPIs, risks, success metrics.
      Step 2 — Section 2 (Технический дизайн): architecture, data, integrations, tools.
      Step 3 — Sections 3-6: implementation plan, quality, scaling, Action Plan table.

    Each step feeds its output as context into the next call.
    The header follows the canonical prompt template with Цель / Ограничения / Аудитория.
    """
    from langchain_core.messages import SystemMessage, HumanMessage

    lang_instruction = (
        'Отвечай ТОЛЬКО на русском языке. Используй профессиональный технический язык.'
        if language == 'ru'
        else 'Respond ONLY in English. Use professional technical language.'
    )

    task_type = getattr(task, 'task_type', 'feature')
    priority = getattr(task, 'priority', 'medium')
    estimated_hours = getattr(task, 'estimated_hours', 0)
    required_stack = ', '.join(getattr(task, 'required_stack', []) or []) or 'не указан'
    required_role = getattr(task, 'required_role', '') or 'не указана'
    epic_title = task.epic.title if getattr(task, 'epic', None) else 'без эпика'
    project_name = project.name
    project_desc = project.description or ''
    tech_stack = ', '.join(getattr(project, 'tech_stack', []) or []) or 'не указан'
    budget = ''
    if getattr(project, 'budget_min', None) or getattr(project, 'budget_max', None):
        budget = f"{project.budget_min or 0}–{project.budget_max or 0} {project.currency}"

    # Canonical header matching the user's prompt template
    task_header = (
        f"Задача: {task.title}\n"
        f"Цель: достичь {task.description or task.title}\n"
        f"Ограничения: бюджет {budget or 'не указан'}, "
        f"технологии: {required_stack or tech_stack}, "
        f"оценка {estimated_hours}ч\n"
        f"Целевая аудитория: пользователи и администраторы системы «{project_name}»\n"
        f"Краткое описание: {task.description or 'не указано'}"
    )

    task_meta = (
        f"Проект: {project_name}\n"
        f"Описание проекта: {project_desc}\n"
        f"Стек проекта: {tech_stack}\n"
        f"Эпик: {epic_title}\n"
        f"Тип задачи: {task_type} | Приоритет: {priority} | "
        f"Оценка: {estimated_hours}ч | Роль: {required_role}"
    )

    system_role = (
        f"{lang_instruction}\n"
        "Ты — ведущий системный архитектор и бизнес-аналитик. "
        "Разработай подробный план реализации задачи с учётом бизнес-ценности, "
        "технической реализации и рисков."
    )

    llm = _get_llm(temperature=0.3)

    # ── Step 1: Business Analysis (sections 1) ─────────────────────────────────
    logger.info(f"[task_desc:{task.id}] Step 1 — Бизнес-аналитика")
    step1_prompt = (
        f"{task_header}\n\n{task_meta}\n\n"
        "Проанализируй задачу. Верни ТОЛЬКО раздел в markdown:\n\n"
        "## 1. Бизнес-аналитика\n\n"
        "### Проблема, которую решаем\n"
        "<подробное описание проблемы и её влияния на бизнес>\n\n"
        "### KPI и метрики успеха\n"
        "<конкретные измеримые критерии: числа, процентные показатели, временные рамки>\n\n"
        "### Риски (финансовые, юридические, безопасность)\n"
        "<каждый риск с оценкой вероятности (высокая/средняя/низкая) и последствиями>\n\n"
        "### Методы оценки успеха\n"
        "<как конкретно проверяем что задача выполнена успешно>"
    )
    try:
        r1 = llm.invoke([SystemMessage(content=system_role), HumanMessage(content=step1_prompt)])
        business_section = r1.content.strip()
        logger.info(f"[task_desc:{task.id}] Step 1 done ({len(business_section)} chars)")
    except Exception as e:
        logger.error(f"[task_desc:{task.id}] Step 1 failed: {e}")
        return {'success': False, 'error': str(e)}

    # ── Step 2: Technical Design (section 2) ──────────────────────────────────
    logger.info(f"[task_desc:{task.id}] Step 2 — Технический дизайн")
    step2_prompt = (
        f"{task_header}\n\n{task_meta}\n\n"
        f"Результат бизнес-анализа:\n{business_section}\n\n"
        "На основе бизнес-анализа разработай технический дизайн. "
        "Верни ТОЛЬКО раздел в markdown:\n\n"
        "## 2. Технический дизайн\n\n"
        "### Архитектура системы (компоненты, диаграммы)\n"
        "<компоненты с описанием взаимодействий, ASCII-диаграмма если уместно>\n\n"
        "### Схема данных\n"
        "<модели/таблицы, ключевые поля, связи, индексы>\n\n"
        "### Необходимые интеграции (API, протоколы)\n"
        "<внешние сервисы, протоколы обмена данными, форматы>\n\n"
        "### Выбор инструментов (стек, библиотеки, фреймворки)\n"
        "<конкретные инструменты с обоснованием выбора>\n\n"
        "### Ограничения и зависимости\n"
        "<технические ограничения, блокеры, зависимости от других задач>"
    )
    try:
        r2 = llm.invoke([SystemMessage(content=system_role), HumanMessage(content=step2_prompt)])
        technical_section = r2.content.strip()
        logger.info(f"[task_desc:{task.id}] Step 2 done ({len(technical_section)} chars)")
    except Exception as e:
        logger.error(f"[task_desc:{task.id}] Step 2 failed: {e}")
        return {'success': False, 'error': str(e)}

    # ── Step 3: Implementation + Quality + Scaling + Action Table (sections 3-6)
    logger.info(f"[task_desc:{task.id}] Step 3 — Реализация, Качество, Масштабирование, Action Plan")
    step3_prompt = (
        f"{task_header}\n\n{task_meta}\n\n"
        f"Бизнес-анализ (Step 1):\n{business_section}\n\n"
        f"Технический дизайн (Step 2):\n{technical_section}\n\n"
        "На основе анализа выше разработай детальный план реализации. "
        "Верни ТОЛЬКО разделы 3-6 в markdown:\n\n"
        "## 3. Логика реализации\n\n"
        "### Пошаговый план разработки (MVP → Полная версия)\n"
        "<пронумерованные шаги: сначала MVP с минимальным набором функций, затем полная версия>\n\n"
        "### Обработка пограничных случаев\n"
        "<конкретные edge cases и механизм их обработки>\n\n"
        "### Механизмы восстановления после сбоев\n"
        "<retry-логика, fallback, rollback, circuit breaker — конкретно под стек>\n\n"
        "## 4. Качество и контроль\n\n"
        "### Стандарты кода\n"
        "<naming conventions, структура файлов, паттерны, lint/format правила>\n\n"
        "### Стратегия тестирования\n"
        "<unit / integration / e2e — что конкретно тестируем, покрытие, инструменты>\n\n"
        "### Логирование и мониторинг\n"
        "<что логируем, уровни логов, метрики для дашборда, алерты>\n\n"
        "## 5. Масштабирование\n\n"
        "### Горизонтальное и вертикальное масштабирование\n"
        "<стратегии под текущий стек, конкретные решения>\n\n"
        "### Потенциальные узкие места\n"
        "<bottlenecks с оценкой нагрузки и способами устранения>\n\n"
        "## 6. Итоговая таблица «Action Plan»\n\n"
        "| Шаг | Действие | Ответственный | Приоритет | Срок | Ресурсы | Риск |\n"
        "|-----|----------|--------------|-----------|------|---------|------|\n"
        "<заполни 6-10 строк — конкретные действия по реализации этой задачи>"
    )
    try:
        r3 = llm.invoke([SystemMessage(content=system_role), HumanMessage(content=step3_prompt)])
        implementation_section = r3.content.strip()
        logger.info(f"[task_desc:{task.id}] Step 3 done ({len(implementation_section)} chars)")
    except Exception as e:
        logger.error(f"[task_desc:{task.id}] Step 3 failed: {e}")
        return {'success': False, 'error': str(e)}

    # ── Assemble final document ────────────────────────────────────────────────
    header_block = (
        f"# {task.title}\n\n"
        f"> **Задача:** {task.title}  \n"
        f"> **Цель:** {task.description or task.title}  \n"
        f"> **Ограничения:** бюджет {budget or 'не указан'} · стек: {required_stack or tech_stack} · {estimated_hours}ч  \n"
        f"> **Целевая аудитория:** пользователи и администраторы «{project_name}»  \n"
        f"> **Тип:** {task_type} · **Приоритет:** {priority} · **Роль:** {required_role}\n\n"
        f"---"
    )
    full_description = (
        f"{header_block}\n\n"
        f"{business_section}\n\n"
        f"{technical_section}\n\n"
        f"{implementation_section}"
    )
    logger.info(
        f"[task_desc:{task.id}] Description generated: {len(full_description)} chars "
        f"(3 LLM calls)"
    )
    return {'success': True, 'content': full_description}


# ── Helpers ────────────────────────────────────────────────────────────────────

def _clean_json(text: str) -> str:
    text = text.strip()
    if text.startswith('```'):
        lines = text.split('\n')
        text = '\n'.join(lines[1:])
        if text.endswith('```'):
            text = text[:-3]
    return text.strip()
