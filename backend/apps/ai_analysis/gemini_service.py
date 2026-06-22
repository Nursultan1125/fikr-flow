"""
Gemini AI service for project analysis, task parsing, contract generation,
professional TZ creation, and project chat.
"""
import json
import logging
from typing import Optional
from django.conf import settings

logger = logging.getLogger(__name__)

# ─────────────────────────────── Prompts ───────────────────────────────────

LANG_INSTRUCTION = {
    'ru': 'Отвечай ТОЛЬКО на русском языке.',
    'en': 'Respond ONLY in English.',
}

ANALYSIS_PROMPT_TEMPLATE = """
You are an expert software project manager and senior developer with 15+ years of experience.
{lang_instruction}

Analyze the following project context (which may include technical specification, uploaded documents, and meeting transcripts).

PROJECT NAME: {project_name}
DESCRIPTION: {description}

FULL PROJECT CONTEXT (all documents, specs, transcripts):
{full_context}

EXISTING IMPLEMENTATION: {is_partial}
{existing_notes}

Developer hourly rates: {hourly_rates}

RESPOND ONLY WITH VALID JSON (no markdown, no extra text) in this exact format:
{{
  "overall_complexity": <integer 1-10>,
  "complexity_explanation": "<brief explanation>",
  "complexity_breakdown": {{
    "frontend": <1-10>,
    "backend": <1-10>,
    "database": <1-10>,
    "devops": <1-10>,
    "integrations": <1-10>
  }},
  "total_hours_min": <number>,
  "total_hours_max": <number>,
  "hours_breakdown": {{
    "planning": <hours>,
    "design": <hours>,
    "frontend": <hours>,
    "backend": <hours>,
    "testing": <hours>,
    "deployment": <hours>
  }},
  "recommended_team_size_min": <integer>,
  "recommended_team_size_max": <integer>,
  "team_composition": [
    {{"role": "<role>", "count": <integer>, "seniority": "<junior|mid|senior>", "hours": <hours>, "rate_per_hour": <usd>}}
  ],
  "recommended_stack": ["<technology>"],
  "price_min": <number in USD>,
  "price_max": <number in USD>,
  "price_breakdown": {{
    "development": <usd>,
    "design": <usd>,
    "testing": <usd>,
    "project_management": <usd>,
    "deployment_setup": <usd>
  }},
  "timeline_days_min": <integer>,
  "timeline_days_max": <integer>,
  "timeline_breakdown": {{
    "discovery_design": "<N weeks>",
    "development_sprint_1": "<N weeks>",
    "development_sprint_2": "<N weeks>",
    "testing_qa": "<N weeks>",
    "deployment_launch": "<N days>"
  }},
  "suggested_milestones": [
    {{"title": "<milestone>", "week": <week_number>, "deliverables": ["<item>"]}}
  ],
  "epics": [
    {{
      "title": "<epic title>",
      "description": "<brief description>",
      "estimated_hours": <number>,
      "complexity": <1-10>,
      "tasks": [
        {{
          "title": "<task title>",
          "description": "<detailed description of what needs to be done>",
          "task_type": "<feature|bug|improvement|research|design|devops|documentation>",
          "estimated_hours": <number>,
          "complexity": <1-10>,
          "priority": "<low|medium|high|critical>",
          "required_stack": ["<tech>"],
          "required_role": "<developer|designer|devops|qa>",
          "subtasks": [
            {{"title": "<subtask>", "estimated_hours": <number>}}
          ]
        }}
      ]
    }}
  ],
  "risks": [
    {{"level": "<low|medium|high>", "description": "<risk description>", "mitigation": "<mitigation strategy>"}}
  ],
  "recommendations": ["<recommendation>"],
  "executive_summary": "<2-3 paragraph summary of the project for stakeholders>"
}}
"""

AUDIO_TASKS_PROMPT = """
You are a skilled project manager. Below is a transcript from a project meeting.
{lang_instruction}
Extract all tasks, requirements, and action items mentioned.

TRANSCRIPT:
{transcript}

PROJECT CONTEXT: {project_context}

RESPOND ONLY WITH VALID JSON (no markdown):
{{
  "meeting_summary": "<2-3 sentence summary>",
  "key_decisions": ["<decision>"],
  "epics": [
    {{
      "title": "<epic>",
      "description": "<description>",
      "tasks": [
        {{
          "title": "<task>",
          "description": "<what needs to be done>",
          "priority": "<low|medium|high|critical>",
          "task_type": "<feature|bug|improvement|research|design|devops|documentation>",
          "estimated_hours": <number>,
          "assigned_to_note": "<person mentioned if any>",
          "subtasks": [
            {{"title": "<subtask>"}}
          ]
        }}
      ]
    }}
  ],
  "action_items": [
    {{"owner": "<person>", "action": "<what to do>", "deadline": "<mentioned deadline or null>"}}
  ],
  "open_questions": ["<question that needs answering>"]
}}
"""

SPLIT_TASK_PROMPT = """
You are a software architect. Break down the following task into specific, actionable subtasks.
{lang_instruction}

TASK: {task_title}
DESCRIPTION: {task_description}
ESTIMATED HOURS: {estimated_hours}

Create 3-8 concrete subtasks. RESPOND ONLY WITH VALID JSON:
{{
  "subtasks": [
    {{
      "title": "<subtask title>",
      "description": "<what exactly needs to be done>",
      "estimated_hours": <number>
    }}
  ]
}}
"""

CONTRACT_PROMPT_KR = """
You are a professional contract writer specializing in software development agreements under Kyrgyz Republic law.
{lang_instruction}

Generate a comprehensive software development contract based on the project details below.
The contract must comply with the Civil Code of the Kyrgyz Republic (Гражданский кодекс КР).

PROJECT: {project_name}
CLIENT: {client_name}
DEVELOPER/COMPANY: {developer_name}
SCOPE:
{scope}
ESTIMATED PRICE: {price_min} - {price_max} {currency}
TIMELINE: {timeline_min} - {timeline_max} days
TECH STACK: {tech_stack}
MILESTONES: {milestones}

Generate a professional contract in MARKDOWN format covering:
1. Стороны договора (Parties) — with full legal details
2. Предмет договора (Subject) — detailed project scope and deliverables
3. Стоимость и порядок оплаты (Price & Payment) — schedule, milestones, payment terms
4. Сроки выполнения (Timeline) — start/end dates, milestones
5. Права и обязанности сторон (Rights & Obligations)
6. Права интеллектуальной собственности (IP Rights) — per Civil Code KR Art. 1043+
7. Конфиденциальность (Confidentiality)
8. Гарантии и ответственность (Warranties & Liability)
9. Порядок приёмки работ (Acceptance Procedure)
10. Изменение и расторжение договора (Amendment & Termination) — per Civil Code KR Art. 382
11. Разрешение споров (Dispute Resolution) — specify Bishkek arbitration/court
12. Прочие условия (Miscellaneous)
13. Реквизиты и подписи сторон (Details & Signatures)

Use formal legal language appropriate for both Russian and Kyrgyz Republic legal context.
Reference applicable articles of the Civil Code of the Kyrgyz Republic where relevant.
"""

PROFESSIONAL_TZ_PROMPT = """
You are a senior technical writer and systems analyst with 15+ years of experience.
{lang_instruction}

Create a professional, comprehensive Technical Specification (Техническое Задание / ТЗ) document
based on the following project context.

PROJECT NAME: {project_name}
FULL CONTEXT:
{full_context}

TASKS/EPICS IDENTIFIED:
{tasks_summary}

Generate a complete TZ document in MARKDOWN format following ГОСТ 34.602-89 standard where applicable, covering:

# ТЕХНИЧЕСКОЕ ЗАДАНИЕ на разработку "{project_name}"

## 1. Общие сведения
- Полное наименование проекта
- Заказчик и исполнитель
- Основание для разработки

## 2. Назначение и цели создания системы
- Функциональное назначение
- Бизнес-цели

## 3. Характеристика объектов автоматизации

## 4. Требования к системе
### 4.1 Функциональные требования (детально по модулям)
### 4.2 Нефункциональные требования
- Производительность
- Безопасность
- Надёжность
- Масштабируемость
### 4.3 Требования к интерфейсу
### 4.4 Требования к данным

## 5. Состав и содержание работ
### 5.1 Этапы разработки
### 5.2 Перечень задач

## 6. Технический стек и архитектура
- Предлагаемые технологии
- Архитектурные решения

## 7. Порядок контроля и приёмки
- Критерии готовности
- Процедура приёмки

## 8. Требования к документации

## 9. Источники разработки
"""

CHAT_PROMPT = """
You are an AI assistant helping with project planning and management.
{lang_instruction}

You have access to the full project context below and can help with:
- Clarifying requirements
- Estimating tasks
- Suggesting solutions
- Answering questions about the project
- Updating task details
- Generating additional tasks

PROJECT CONTEXT:
{project_context}

CHAT HISTORY:
{chat_history}

USER MESSAGE: {user_message}

Provide a helpful, concise response. If suggesting changes to tasks or estimates, be specific.
"""


def _clean_json(text: str) -> str:
    text = text.strip()
    if text.startswith('```'):
        lines = text.split('\n')
        text = '\n'.join(lines[1:])
        if text.endswith('```'):
            text = text[:-3]
    return text.strip()


class GeminiService:
    def __init__(self):
        self.api_key = settings.GEMINI_API_KEY
        self._client = None

    def _get_client(self):
        if not self._client:
            from google import genai
            self._client = genai.Client(api_key=self.api_key)
        return self._client

    def _generate(self, prompt: str) -> str:
        client = self._get_client()
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
        )
        return response.text

    def analyze_project(self, project, full_context: str = '') -> dict:
        """Analyze a project using full multi-document context."""
        lang = getattr(project, 'preferred_language', 'ru')
        rate = float(getattr(project, 'developer_rate', 0) or 0)
        rates_by_role = getattr(project, 'hourly_rates_by_role', {}) or {}
        hourly_rates_str = json.dumps({'default': rate, **rates_by_role}) if rate or rates_by_role else 'not specified'

        if not full_context:
            from apps.ai_analysis.context_builder import build_project_context
            full_context = build_project_context(project)

        prompt = ANALYSIS_PROMPT_TEMPLATE.format(
            lang_instruction=LANG_INSTRUCTION.get(lang, LANG_INSTRUCTION['ru']),
            project_name=project.name,
            description=project.description,
            full_context=full_context,
            is_partial='Yes — partially implemented' if project.is_partially_implemented else 'No — new project',
            existing_notes=project.existing_implementation_notes or 'N/A',
            hourly_rates=hourly_rates_str,
        )
        try:
            text = self._generate(prompt)
            result = json.loads(_clean_json(text))
            return {'success': True, 'data': result}
        except json.JSONDecodeError as e:
            logger.error(f"Gemini JSON parse error: {e}")
            return {'success': False, 'error': f'JSON parse error: {str(e)}'}
        except Exception as e:
            logger.error(f"Gemini API error: {e}")
            return {'success': False, 'error': str(e)}

    def extract_tasks_from_transcript(self, transcript: str, project_context: str = '',
                                      language: str = 'ru') -> dict:
        prompt = AUDIO_TASKS_PROMPT.format(
            lang_instruction=LANG_INSTRUCTION.get(language, LANG_INSTRUCTION['ru']),
            transcript=transcript,
            project_context=project_context or 'General software project',
        )
        try:
            text = self._generate(prompt)
            result = json.loads(_clean_json(text))
            return {'success': True, 'data': result}
        except Exception as e:
            logger.error(f"Gemini transcript parsing error: {e}")
            return {'success': False, 'error': str(e)}

    def split_task_to_subtasks(self, task_title: str, task_description: str,
                               estimated_hours: float, language: str = 'ru') -> dict:
        prompt = SPLIT_TASK_PROMPT.format(
            lang_instruction=LANG_INSTRUCTION.get(language, LANG_INSTRUCTION['ru']),
            task_title=task_title,
            task_description=task_description or 'No description provided',
            estimated_hours=estimated_hours,
        )
        try:
            text = self._generate(prompt)
            result = json.loads(_clean_json(text))
            return {'success': True, 'subtasks': result.get('subtasks', [])}
        except Exception as e:
            logger.error(f"Split task error: {e}")
            return {'success': False, 'error': str(e)}

    def generate_contract(
        self,
        project_name: str, client_name: str, developer_name: str,
        scope: str, price_min: float, price_max: float, currency: str,
        timeline_min: int, timeline_max: int,
        tech_stack: list, milestones: list, language: str = 'ru',
    ) -> dict:
        prompt = CONTRACT_PROMPT_KR.format(
            lang_instruction=LANG_INSTRUCTION.get(language, LANG_INSTRUCTION['ru']),
            project_name=project_name,
            client_name=client_name,
            developer_name=developer_name,
            scope=scope,
            price_min=price_min,
            price_max=price_max,
            currency=currency,
            timeline_min=timeline_min,
            timeline_max=timeline_max,
            tech_stack=', '.join(tech_stack),
            milestones=json.dumps(milestones, ensure_ascii=False, indent=2),
        )
        try:
            content = self._generate(prompt)
            return {'success': True, 'content': content}
        except Exception as e:
            logger.error(f"Contract generation error: {e}")
            return {'success': False, 'error': str(e)}

    def generate_professional_tz(self, project, full_context: str = '') -> dict:
        """Generate a professional Technical Specification (TZ/ТЗ) document."""
        lang = getattr(project, 'preferred_language', 'ru')
        if not full_context:
            from apps.ai_analysis.context_builder import build_project_context
            full_context = build_project_context(project)

        # Build tasks summary
        tasks_lines = []
        try:
            epics = project.epics.prefetch_related('tasks').all()
            for epic in epics:
                tasks_lines.append(f"\n### {epic.title}")
                for task in epic.tasks.all():
                    tasks_lines.append(f"  - {task.title} ({task.estimated_hours}h)")
        except Exception:
            pass

        prompt = PROFESSIONAL_TZ_PROMPT.format(
            lang_instruction=LANG_INSTRUCTION.get(lang, LANG_INSTRUCTION['ru']),
            project_name=project.name,
            full_context=full_context,
            tasks_summary='\n'.join(tasks_lines) or 'Задачи ещё не определены.',
        )
        try:
            content = self._generate(prompt)
            return {'success': True, 'content': content}
        except Exception as e:
            logger.error(f"TZ generation error: {e}")
            return {'success': False, 'error': str(e)}

    def chat_about_project(self, project, project_context: str,
                           user_message: str, chat_history: str = '',
                           language: str = 'ru') -> dict:
        prompt = CHAT_PROMPT.format(
            lang_instruction=LANG_INSTRUCTION.get(language, LANG_INSTRUCTION['ru']),
            project_context=project_context,
            chat_history=chat_history or 'No previous messages.',
            user_message=user_message,
        )
        try:
            response = self._generate(prompt)
            return {'success': True, 'response': response}
        except Exception as e:
            logger.error(f"Chat error: {e}")
            return {'success': False, 'error': str(e), 'response': 'Ошибка при обработке запроса.'}

    def transcribe_audio_with_gemini(self, audio_file_path: str) -> dict:
        client = self._get_client()
        try:
            audio_file = client.files.upload(file=audio_file_path)
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=[
                    audio_file,
                    "Transcribe this audio recording accurately. Include speaker identification if multiple speakers are present. Format as: [Speaker X]: <text>",
                ],
            )
            return {'success': True, 'transcript': response.text}
        except Exception as e:
            logger.error(f"Audio transcription error: {e}")
            return {'success': False, 'error': str(e)}


gemini_service = GeminiService()
