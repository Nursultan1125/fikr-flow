"""
Project context builder.

Two modes:
─────────────────────────────────────────────────────────────────────────────
1. OPTIMISED (default) — uses LangChain langchain_service.build_optimised_context()
   • Each document is summarised with MapReduce (map: chunk summaries, reduce: merge)
   • Summaries are cached in Redis (24h) and persisted in DB (zero future cost)
   • Typical context: 3-8k chars regardless of document size
   • Token savings: up to 95% vs raw approach

2. FULL (fallback) — concatenates all raw texts, truncated to MAX_CONTEXT_CHARS
   • Used when LangChain is unavailable or for debugging
─────────────────────────────────────────────────────────────────────────────
"""

import logging

logger = logging.getLogger(__name__)

MAX_CONTEXT_CHARS = 60_000  # hard limit for full (non-LangChain) mode


def build_project_context(project, language: str = None, optimised: bool = True) -> str:
    """
    Return aggregated text context for a project.

    Args:
        project:    Project ORM instance
        language:   'ru' | 'en' — defaults to project.preferred_language
        optimised:  True → use LangChain summarisation (saves tokens)
                    False → raw concatenation (full text, debugging only)
    """
    if language is None:
        language = getattr(project, 'preferred_language', 'ru') or 'ru'

    if optimised:
        return _build_optimised(project, language)
    else:
        return _build_full(project)


def _build_optimised(project, language: str) -> str:
    """Delegate to LangChain service for token-efficient context."""
    try:
        from apps.ai_analysis.langchain_service import build_optimised_context
        return build_optimised_context(project, language=language)
    except ImportError:
        logger.warning("LangChain not installed — falling back to full context")
        return _build_full(project)
    except Exception as e:
        logger.error(f"Optimised context failed, falling back: {e}")
        return _build_full(project)


def _build_full(project) -> str:
    """Raw context: concatenate all texts. Used as fallback only."""
    sections = []

    sections.append(f"# Проект: {project.name}\n{project.description}")

    if project.technical_spec:
        sections.append(f"## Техническое задание\n{project.technical_spec}")

    try:
        for doc in project.spec_documents.exclude(extracted_text='').order_by('created_at'):
            sections.append(f"## Документ: {doc.original_filename}\n{doc.extracted_text}")
    except Exception as e:
        logger.warning(f"Could not load spec_documents: {e}")

    try:
        docs = project.documents.filter(
            processing_status='completed'
        ).exclude(extracted_text='').order_by('created_at')
        for doc in docs:
            header = f"## Документ: {doc.title or doc.original_filename}"
            sections.append(f"{header}\n{doc.extracted_text}")
    except Exception as e:
        logger.warning(f"Could not load documents: {e}")

    try:
        audio_files = project.audio_files.filter(
            processing_status__in=['transcribed', 'completed']
        ).exclude(transcript='').order_by('created_at')
        for af in audio_files:
            header = f"## Транскрипция: {af.meeting_title or af.original_filename}"
            sections.append(f"{header}\n{af.transcript}")
    except Exception as e:
        logger.warning(f"Could not load audio: {e}")

    try:
        tasks = project.tasks.filter(included_in_estimate=True)[:50]
        if tasks:
            lines = [
                f"- [{t.task_type}] {t.title} ({t.estimated_hours}h, {t.priority})"
                for t in tasks
            ]
            sections.append("## Задачи\n" + '\n'.join(lines))
    except Exception as e:
        logger.warning(f"Could not load tasks: {e}")

    try:
        analysis = (
            project.analyses
            .filter(status='completed')
            .order_by('-created_at')
            .first()
        )
        if analysis:
            a = analysis
            parts = [f"## Анализ проекта (AI, {a.created_at.strftime('%d.%m.%Y')})"]
            if a.executive_summary:
                parts.append(f"Резюме: {a.executive_summary}")
            parts.append(f"Сложность: {a.overall_complexity}/10")
            parts.append(f"Часов: {a.total_hours_min}–{a.total_hours_max}")
            if a.price_min:
                parts.append(f"Стоимость: ${a.price_min:,.0f}–${a.price_max:,.0f}")
            if a.risks:
                parts.append("Риски: " + '; '.join(
                    r.get('description', '') for r in a.risks[:3]
                ))
            if a.recommendations:
                parts.append("Рекомендации: " + '; '.join(a.recommendations[:3]))
            sections.append('\n'.join(parts))
    except Exception as e:
        logger.warning(f"Could not load analysis: {e}")

    full = '\n\n'.join(sections)
    if len(full) > MAX_CONTEXT_CHARS:
        full = full[:MAX_CONTEXT_CHARS] + '\n\n[...контекст обрезан...]'
    return full
