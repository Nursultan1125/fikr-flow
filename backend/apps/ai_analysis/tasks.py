"""Celery tasks for AI analysis."""
import logging
from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def analyze_project_task(self, project_id: str, analysis_id: str):
    """
    Run AI analysis for a project in the background.

    Uses LangChain (with fallback to raw Gemini):
    - LangChain builds optimised context (document summaries, not full text)
    - Typical token usage: ~5-10k instead of 50-100k with raw approach
    """
    from apps.projects.models import Project
    from apps.ai_analysis.models import ProjectAnalysis
    from apps.tasks.models import Epic, Task, SubTask

    try:
        project = Project.objects.get(id=project_id)
        analysis = ProjectAnalysis.objects.get(id=analysis_id)
        analysis.status = ProjectAnalysis.AnalysisStatus.PROCESSING
        analysis.save(update_fields=['status'])

        lang = getattr(project, 'preferred_language', 'ru') or 'ru'

        # Try LangChain first; fallback to raw Gemini service
        try:
            from apps.ai_analysis.langchain_service import analyse_project_with_langchain
            result = analyse_project_with_langchain(project, language=lang)
        except ImportError:
            from apps.ai_analysis.gemini_service import gemini_service
            from apps.ai_analysis.context_builder import build_project_context
            full_context = build_project_context(project)
            result = gemini_service.analyze_project(project, full_context=full_context)

        if not result['success']:
            analysis.status = ProjectAnalysis.AnalysisStatus.FAILED
            analysis.error_message = result.get('error', 'Unknown error')
            analysis.save()
            return

        data = result['data']
        analysis.overall_complexity = data.get('overall_complexity', 5)
        analysis.complexity_explanation = data.get('complexity_explanation', '')
        analysis.complexity_breakdown = data.get('complexity_breakdown', {})
        analysis.total_hours_min = data.get('total_hours_min', 0)
        analysis.total_hours_max = data.get('total_hours_max', 0)
        analysis.hours_breakdown = data.get('hours_breakdown', {})
        analysis.recommended_team_size_min = data.get('recommended_team_size_min', 1)
        analysis.recommended_team_size_max = data.get('recommended_team_size_max', 3)
        analysis.team_composition = data.get('team_composition', [])
        analysis.recommended_stack = data.get('recommended_stack', [])
        analysis.price_min = data.get('price_min', 0)
        analysis.price_max = data.get('price_max', 0)
        analysis.price_breakdown = data.get('price_breakdown', {})
        analysis.timeline_days_min = data.get('timeline_days_min', 0)
        analysis.timeline_days_max = data.get('timeline_days_max', 0)
        analysis.timeline_breakdown = data.get('timeline_breakdown', {})
        analysis.suggested_milestones = data.get('suggested_milestones', [])
        analysis.risks = data.get('risks', [])
        analysis.recommendations = data.get('recommendations', [])
        analysis.executive_summary = data.get('executive_summary', '')
        analysis.status = ProjectAnalysis.AnalysisStatus.COMPLETED
        analysis.save()

        # Auto-create epics and tasks from analysis
        if data.get('epics'):
            for epic_order, epic_data in enumerate(data['epics']):
                epic = Epic.objects.create(
                    project=project,
                    title=epic_data['title'],
                    description=epic_data.get('description', ''),
                    estimated_hours=epic_data.get('estimated_hours', 0),
                    complexity_score=epic_data.get('complexity', 5),
                    order=epic_order,
                )
                for task_order, task_data in enumerate(epic_data.get('tasks', [])):
                    task = Task.objects.create(
                        project=project,
                        epic=epic,
                        title=task_data['title'],
                        description=task_data.get('description', ''),
                        task_type=task_data.get('task_type', 'feature'),
                        estimated_hours=task_data.get('estimated_hours', 0),
                        complexity_score=task_data.get('complexity', 5),
                        priority=task_data.get('priority', 'medium'),
                        required_stack=task_data.get('required_stack', []),
                        required_role=task_data.get('required_role', ''),
                        order=task_order,
                    )
                    for sub_order, subtask_data in enumerate(task_data.get('subtasks', [])):
                        SubTask.objects.create(
                            task=task,
                            title=subtask_data['title'],
                            estimated_hours=subtask_data.get('estimated_hours', 0),
                            order=sub_order,
                        )

        logger.info(f"Analysis completed for project {project_id}")

    except Exception as exc:
        logger.error(f"Analysis task failed: {exc}")
        try:
            analysis = ProjectAnalysis.objects.get(id=analysis_id)
            analysis.status = ProjectAnalysis.AnalysisStatus.FAILED
            analysis.error_message = str(exc)
            analysis.save()
        except Exception:
            pass
        raise self.retry(exc=exc)


@shared_task(bind=True, max_retries=3, default_retry_delay=30)
def process_audio_task(
    self,
    audio_file_id: str,
    project_id: str,
    auto_create_tasks: bool = True,
    engine: str = 'whisper',
):
    """
    Transcribe audio using local Whisper, then extract tasks via Gemini.

    Flow:
        1. Whisper (local, offline) → full transcript with timestamps
        2. Gemini (cloud) → parse transcript into structured epics/tasks
        3. Auto-create Task objects in DB (if auto_create_tasks=True)
    """
    from apps.audio.models import AudioFile
    from apps.projects.models import Project
    from apps.audio.whisper_service import transcribe_local
    from apps.ai_analysis.gemini_service import gemini_service
    from apps.tasks.models import Epic, Task, SubTask

    try:
        audio_file = AudioFile.objects.get(id=audio_file_id)
        project = Project.objects.get(id=project_id)

        audio_file.processing_status = AudioFile.ProcessingStatus.PROCESSING
        audio_file.transcription_engine = engine
        audio_file.save(update_fields=['processing_status', 'transcription_engine'])

        file_path = audio_file.file.path

        # ── Step 1: Transcription ──────────────────────────────────────────
        if engine == 'whisper':
            logger.info(f"[audio:{audio_file_id}] Starting Whisper transcription…")
            result = transcribe_local(file_path)
        else:
            logger.info(f"[audio:{audio_file_id}] Starting Gemini transcription…")
            result = gemini_service.transcribe_audio_with_gemini(file_path)
            # Normalise Gemini result to same shape
            if result.get('success'):
                result['plain_text'] = result.get('transcript', '')
                result['segments'] = []
                result['language'] = 'unknown'
                result['duration'] = None
                result['model_used'] = 'gemini'

        if not result['success']:
            audio_file.processing_status = AudioFile.ProcessingStatus.FAILED
            audio_file.error_message = result.get('error', 'Transcription failed')
            audio_file.save()
            return

        # Whisper returns timestamped transcript; use plain_text for task extraction
        transcript_for_display = result.get('transcript', result.get('plain_text', ''))
        transcript_for_ai = result.get('plain_text', transcript_for_display)

        audio_file.transcript = transcript_for_display
        audio_file.transcript_segments = result.get('segments', [])
        audio_file.detected_language = result.get('language', '')
        audio_file.whisper_model = result.get('model_used', '')
        if result.get('duration'):
            audio_file.duration_seconds = result['duration']
        audio_file.processing_status = AudioFile.ProcessingStatus.TRANSCRIBED
        audio_file.save()

        logger.info(f"[audio:{audio_file_id}] Transcription done. Language: {audio_file.detected_language}")

        # ── Step 2: Task extraction via Gemini ────────────────────────────
        if not auto_create_tasks:
            audio_file.processing_status = AudioFile.ProcessingStatus.COMPLETED
            audio_file.save(update_fields=['processing_status'])
            return

        audio_file.processing_status = AudioFile.ProcessingStatus.EXTRACTING
        audio_file.save(update_fields=['processing_status'])

        extract_result = gemini_service.extract_tasks_from_transcript(
            transcript=transcript_for_ai,
            project_context=f"{project.name}: {project.description}",
        )

        if not extract_result['success']:
            # Transcription succeeded but extraction failed — still mark completed
            logger.warning(f"[audio:{audio_file_id}] Task extraction failed: {extract_result.get('error')}")
            audio_file.processing_status = AudioFile.ProcessingStatus.COMPLETED
            audio_file.save(update_fields=['processing_status'])
            return

        data = extract_result['data']
        audio_file.extracted_tasks_data = data
        audio_file.processing_status = AudioFile.ProcessingStatus.COMPLETED
        audio_file.save()

        # ── Step 3: Create Epics / Tasks / SubTasks in DB ─────────────────
        for epic_data in data.get('epics', []):
            epic = Epic.objects.create(
                project=project,
                title=epic_data['title'],
                description=epic_data.get('description', ''),
            )
            for task_data in epic_data.get('tasks', []):
                task = Task.objects.create(
                    project=project,
                    epic=epic,
                    title=task_data['title'],
                    description=task_data.get('description', ''),
                    priority=task_data.get('priority', 'medium'),
                    task_type=task_data.get('task_type', 'feature'),
                    estimated_hours=task_data.get('estimated_hours', 0),
                )
                for subtask_data in task_data.get('subtasks', []):
                    SubTask.objects.create(
                        task=task,
                        title=subtask_data['title'],
                    )

        logger.info(f"Audio processing completed for {audio_file_id}")

    except Exception as exc:
        logger.error(f"Audio task failed: {exc}")
        try:
            audio_file = AudioFile.objects.get(id=audio_file_id)
            audio_file.processing_status = 'failed'
            audio_file.error_message = str(exc)
            audio_file.save()
        except Exception:
            pass
        raise self.retry(exc=exc)


@shared_task(bind=True, max_retries=2)
def generate_contract_task(self, contract_id: str):
    """Generate contract content using Gemini."""
    from apps.contracts.models import Contract
    from apps.ai_analysis.gemini_service import gemini_service

    try:
        contract = Contract.objects.select_related('project').get(id=contract_id)
        project = contract.project

        latest_analysis = project.analyses.filter(
            status='completed'
        ).order_by('-created_at').first()

        from apps.ai_analysis.context_builder import build_project_context
        scope = build_project_context(project)
        lang = getattr(project, 'preferred_language', 'ru')

        result = gemini_service.generate_contract(
            project_name=project.name,
            client_name=contract.client_name or 'Client',
            developer_name=contract.developer_name or 'Development Team',
            scope=scope,
            price_min=float(latest_analysis.price_min) if latest_analysis else float(project.budget_min or 0),
            price_max=float(latest_analysis.price_max) if latest_analysis else float(project.budget_max or 0),
            currency=project.currency,
            timeline_min=latest_analysis.timeline_days_min if latest_analysis else 30,
            timeline_max=latest_analysis.timeline_days_max if latest_analysis else 90,
            tech_stack=project.tech_stack or [],
            milestones=latest_analysis.suggested_milestones if latest_analysis else [],
            language=lang,
        )

        if result['success']:
            contract.content = result['content']
            contract.status = 'draft'
            contract.save()
        else:
            contract.status = 'failed'
            contract.save()

    except Exception as exc:
        logger.error(f"Contract generation failed: {exc}")
        raise self.retry(exc=exc)


@shared_task(bind=True, max_retries=2)
def generate_task_description_task(self, task_id: str):
    """
    Generate a detailed technical description for a task using 3 sequential LLM calls.

    Flow:
        Step 1 — Business Analysis (KPIs, risks, success metrics)
        Step 2 — Technical Design (architecture, data schema, integrations, stack)
        Step 3 — Implementation plan + quality standards + scaling + action table

    Each step feeds its result as context into the next, building a comprehensive
    technical specification stored in task.technical_description.
    """
    from apps.tasks.models import Task

    try:
        task = Task.objects.select_related('project', 'epic').get(id=task_id)
        lang = getattr(task.project, 'preferred_language', 'ru') or 'ru'

        task.description_status = 'processing'
        task.save(update_fields=['description_status'])
        logger.info(f"[task_desc:{task_id}] Starting description generation (lang={lang})")

        try:
            from apps.ai_analysis.langchain_service import generate_task_description
            result = generate_task_description(task, task.project, language=lang)
        except ImportError:
            # Fallback: single-shot raw Gemini description
            from apps.ai_analysis.gemini_service import gemini_service
            from apps.ai_analysis.context_builder import build_project_context
            context = build_project_context(task.project)
            prompt = (
                f"Project: {task.project.name}\n"
                f"Task: {task.title}\nType: {task.task_type}\n"
                f"Priority: {task.priority}\nEstimate: {task.estimated_hours}h\n"
                f"Description: {task.description or 'none'}\n"
                f"Project context: {context[:2000]}\n\n"
                "Write a detailed technical specification for this task covering: "
                "business value, technical design, implementation steps, quality criteria, "
                "and risks. Use markdown format."
            )
            result = gemini_service.chat_about_project(
                project=task.project,
                project_context=context,
                user_message=prompt,
                language=lang,
            )
            if result.get('success'):
                result = {'success': True, 'content': result['response']}

        if result['success']:
            task.technical_description = result['content']
            task.description_status = 'completed'
            task.save(update_fields=['technical_description', 'description_status'])
            logger.info(f"[task_desc:{task_id}] Description completed ({len(result['content'])} chars)")
        else:
            task.description_status = 'failed'
            task.save(update_fields=['description_status'])
            logger.error(f"[task_desc:{task_id}] Description failed: {result.get('error')}")

    except Exception as exc:
        logger.error(f"[task_desc:{task_id}] Task failed: {exc}")
        try:
            task = Task.objects.get(id=task_id)
            task.description_status = 'failed'
            task.save(update_fields=['description_status'])
        except Exception:
            pass
        raise self.retry(exc=exc)


@shared_task(bind=True, max_retries=2)
def generate_tz_task(self, project_id: str):
    """
    Generate professional Technical Specification (GOST 34.602-89 structure).
    Uses LangChain with optimised context to minimise token spend.
    """
    from apps.projects.models import Project

    try:
        project = Project.objects.get(id=project_id)
        lang = getattr(project, 'preferred_language', 'ru') or 'ru'

        try:
            from apps.ai_analysis.langchain_service import generate_tz_with_langchain
            result = generate_tz_with_langchain(project, language=lang)
        except ImportError:
            from apps.ai_analysis.gemini_service import gemini_service
            from apps.ai_analysis.context_builder import build_project_context
            full_context = build_project_context(project)
            result = gemini_service.generate_professional_tz(project, full_context=full_context)

        if result['success']:
            project.technical_spec = result['content']
            project.save(update_fields=['technical_spec'])
            logger.info(f"TZ generated for project {project_id}")
            return {'success': True}
        else:
            logger.error(f"TZ generation failed: {result.get('error')}")
            return {'success': False, 'error': result.get('error')}

    except Exception as exc:
        logger.error(f"TZ task failed: {exc}")
        raise self.retry(exc=exc)
