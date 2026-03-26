"""
Local Whisper transcription service.

Whisper runs fully offline — no API key required.
Model is loaded once and cached in memory for subsequent calls.

Model size reference:
  tiny   ~39M params  ~1 GB RAM  fastest, lower accuracy
  base   ~74M params  ~1 GB RAM
  small  ~244M params ~2 GB RAM  ← recommended default
  medium ~769M params ~5 GB RAM  better for noisy audio
  large  ~1.5B params ~10 GB RAM best accuracy, slow on CPU
  large-v3  same size, best overall quality

Device:
  cpu  — works everywhere, slower (~5–10x real-time for small model)
  cuda — requires NVIDIA GPU, much faster
"""

import logging
import os
import threading
from typing import Optional

logger = logging.getLogger(__name__)

_model = None
_model_lock = threading.Lock()
_loaded_model_name: Optional[str] = None


def _get_model(model_name: str, device: str):
    """Load Whisper model lazily and cache it in memory."""
    global _model, _loaded_model_name

    with _model_lock:
        if _model is not None and _loaded_model_name == model_name:
            return _model

        logger.info(f"Loading Whisper model '{model_name}' on device '{device}'…")
        try:
            import whisper
            _model = whisper.load_model(model_name, device=device)
            _loaded_model_name = model_name
            logger.info(f"Whisper model '{model_name}' loaded successfully.")
            return _model
        except Exception as e:
            logger.error(f"Failed to load Whisper model: {e}")
            raise


def transcribe_local(
    file_path: str,
    language: Optional[str] = None,
    model_name: Optional[str] = None,
    device: Optional[str] = None,
) -> dict:
    """
    Transcribe an audio/video file using local Whisper.

    Returns:
        {
            "success": True,
            "transcript": "full text",
            "segments": [...],        # word-level timestamps
            "language": "en",
            "duration": 123.4,        # seconds
        }
    """
    from django.conf import settings

    model_name = model_name or getattr(settings, 'WHISPER_MODEL', 'small')
    device = device or getattr(settings, 'WHISPER_DEVICE', 'cpu')

    if not os.path.exists(file_path):
        return {'success': False, 'error': f'File not found: {file_path}'}

    try:
        model = _get_model(model_name, device)

        transcribe_options: dict = {
            'fp16': device == 'cuda',
            'verbose': False,
        }
        if language:
            transcribe_options['language'] = language

        logger.info(f"Transcribing '{os.path.basename(file_path)}' with Whisper {model_name}…")
        result = model.transcribe(file_path, **transcribe_options)

        # Format segments with timestamps
        formatted_segments = [
            {
                'start': round(seg['start'], 2),
                'end': round(seg['end'], 2),
                'text': seg['text'].strip(),
            }
            for seg in result.get('segments', [])
        ]

        # Build readable transcript with timestamps
        lines = [f"[{_fmt_time(s['start'])} → {_fmt_time(s['end'])}] {s['text']}" for s in formatted_segments]
        full_transcript = '\n'.join(lines) if lines else result.get('text', '')

        duration = formatted_segments[-1]['end'] if formatted_segments else 0

        logger.info(f"Transcription complete. Duration: {duration:.1f}s, Language: {result.get('language')}")

        return {
            'success': True,
            'transcript': full_transcript,
            'plain_text': result.get('text', '').strip(),
            'segments': formatted_segments,
            'language': result.get('language', 'unknown'),
            'duration': duration,
            'model_used': model_name,
        }

    except Exception as e:
        logger.error(f"Whisper transcription failed: {e}", exc_info=True)
        return {'success': False, 'error': str(e)}


def _fmt_time(seconds: float) -> str:
    """Format seconds to MM:SS."""
    m = int(seconds // 60)
    s = int(seconds % 60)
    return f"{m:02d}:{s:02d}"


def detect_language(file_path: str, model_name: Optional[str] = None, device: Optional[str] = None) -> dict:
    """Detect the spoken language of an audio file without full transcription."""
    from django.conf import settings
    import numpy as np

    model_name = model_name or getattr(settings, 'WHISPER_MODEL', 'small')
    device = device or getattr(settings, 'WHISPER_DEVICE', 'cpu')

    try:
        import whisper
        model = _get_model(model_name, device)
        audio = whisper.load_audio(file_path)
        audio = whisper.pad_or_trim(audio)
        mel = whisper.log_mel_spectrogram(audio).to(model.device)
        _, probs = model.detect_language(mel)
        detected = max(probs, key=probs.get)
        return {'success': True, 'language': detected, 'probabilities': {k: round(v, 3) for k, v in sorted(probs.items(), key=lambda x: -x[1])[:5]}}
    except Exception as e:
        return {'success': False, 'error': str(e)}
