"""
Gemini AI service for project analysis and task parsing.
"""
import json
import logging
from typing import Optional
from django.conf import settings

logger = logging.getLogger(__name__)

ANALYSIS_PROMPT_TEMPLATE = """
You are an expert software project manager and senior developer with 15+ years of experience.
Analyze the following project technical specification and provide a comprehensive assessment.

PROJECT NAME: {project_name}
DESCRIPTION: {description}
TECHNICAL SPECIFICATION:
{technical_spec}

EXISTING IMPLEMENTATION: {is_partial}
{existing_notes}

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
    {{"role": "<role>", "count": <integer>, "seniority": "<junior|mid|senior>", "hours": <hours>}}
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
          "description": "<description>",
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
  "recommendations": ["<recommendation>"]
}}
"""

AUDIO_TASKS_PROMPT = """
You are a skilled project manager. Below is a transcript from a project meeting.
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

CONTRACT_PROMPT = """
You are a professional contract writer specializing in software development agreements.
Generate a comprehensive software development contract based on the project details below.

PROJECT: {project_name}
CLIENT: {client_name}
DEVELOPER/COMPANY: {developer_name}
SCOPE:
{scope}
ESTIMATED PRICE: {price_min} - {price_max} {currency}
TIMELINE: {timeline_min} - {timeline_max} days
TECH STACK: {tech_stack}
MILESTONES: {milestones}

Generate a professional, legally sound contract in MARKDOWN format covering:
1. Parties involved
2. Project scope and deliverables
3. Payment terms and schedule
4. Timeline and milestones
5. Intellectual property rights
6. Confidentiality clause
7. Warranties and limitations
8. Change request process
9. Termination clause
10. Dispute resolution
11. Signatures section

Use professional legal language appropriate for a software development agreement.
"""


class GeminiService:
    def __init__(self):
        self.api_key = settings.GEMINI_API_KEY
        self._client = None

    def _get_client(self):
        if not self._client:
            import google.generativeai as genai
            genai.configure(api_key=self.api_key)
            self._client = genai.GenerativeModel('gemini-1.5-pro')
        return self._client

    def analyze_project(self, project) -> dict:
        """Analyze a project from its technical specification."""
        model = self._get_client()
        prompt = ANALYSIS_PROMPT_TEMPLATE.format(
            project_name=project.name,
            description=project.description,
            technical_spec=project.technical_spec or 'Not provided',
            is_partial='Yes - partially implemented' if project.is_partially_implemented else 'No - new project',
            existing_notes=project.existing_implementation_notes or 'N/A',
        )
        try:
            response = model.generate_content(prompt)
            text = response.text.strip()
            # Clean up potential markdown code fences
            if text.startswith('```'):
                text = text.split('```')[1]
                if text.startswith('json'):
                    text = text[4:]
            result = json.loads(text)
            return {'success': True, 'data': result}
        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse Gemini JSON response: {e}")
            return {'success': False, 'error': f'JSON parse error: {str(e)}', 'raw': response.text if 'response' in dir() else ''}
        except Exception as e:
            logger.error(f"Gemini API error: {e}")
            return {'success': False, 'error': str(e)}

    def extract_tasks_from_transcript(self, transcript: str, project_context: str = '') -> dict:
        """Extract tasks from a meeting transcript."""
        model = self._get_client()
        prompt = AUDIO_TASKS_PROMPT.format(
            transcript=transcript,
            project_context=project_context or 'General software project',
        )
        try:
            response = model.generate_content(prompt)
            text = response.text.strip()
            if text.startswith('```'):
                text = text.split('```')[1]
                if text.startswith('json'):
                    text = text[4:]
            result = json.loads(text)
            return {'success': True, 'data': result}
        except Exception as e:
            logger.error(f"Gemini transcript parsing error: {e}")
            return {'success': False, 'error': str(e)}

    def generate_contract(
        self,
        project_name: str,
        client_name: str,
        developer_name: str,
        scope: str,
        price_min: float,
        price_max: float,
        currency: str,
        timeline_min: int,
        timeline_max: int,
        tech_stack: list,
        milestones: list,
    ) -> dict:
        """Generate a project contract."""
        model = self._get_client()
        prompt = CONTRACT_PROMPT.format(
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
            milestones=json.dumps(milestones, indent=2),
        )
        try:
            response = model.generate_content(prompt)
            return {'success': True, 'content': response.text}
        except Exception as e:
            logger.error(f"Contract generation error: {e}")
            return {'success': False, 'error': str(e)}

    def transcribe_audio_with_gemini(self, audio_file_path: str) -> dict:
        """Transcribe audio file using Gemini's multimodal capabilities."""
        import google.generativeai as genai
        genai.configure(api_key=self.api_key)
        model = genai.GenerativeModel('gemini-1.5-pro')
        try:
            audio_file = genai.upload_file(path=audio_file_path)
            response = model.generate_content([
                audio_file,
                "Transcribe this audio recording accurately. Include speaker identification if multiple speakers are present. Format as: [Speaker X]: <text>"
            ])
            return {'success': True, 'transcript': response.text}
        except Exception as e:
            logger.error(f"Audio transcription error: {e}")
            return {'success': False, 'error': str(e)}


gemini_service = GeminiService()
