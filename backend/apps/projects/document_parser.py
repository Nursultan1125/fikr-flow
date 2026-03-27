"""
Utility for extracting plain text from uploaded DOCX and PDF files.
"""
from __future__ import annotations

import io
import logging

logger = logging.getLogger(__name__)

SUPPORTED_EXTENSIONS = {'.docx', '.pdf'}


def extract_text(file, filename: str) -> str:
    """
    Extract plain text from an in-memory file-like object or Django UploadedFile.

    Supports .docx (via python-docx) and .pdf (via PyPDF2).
    Returns the extracted text as a single string.
    Raises ValueError for unsupported file types.
    """
    lower = filename.lower()

    if lower.endswith('.docx'):
        return _extract_docx(file)
    elif lower.endswith('.pdf'):
        return _extract_pdf(file)
    else:
        ext = lower.rsplit('.', 1)[-1] if '.' in lower else 'unknown'
        raise ValueError(f"Unsupported file type: .{ext}. Only .docx and .pdf are supported.")


def _extract_docx(file) -> str:
    from docx import Document

    raw = file.read() if hasattr(file, 'read') else file
    doc = Document(io.BytesIO(raw))

    parts: list[str] = []
    for para in doc.paragraphs:
        text = para.text.strip()
        if text:
            parts.append(text)

    for table in doc.tables:
        for row in table.rows:
            row_cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if row_cells:
                parts.append(' | '.join(row_cells))

    return '\n'.join(parts)


def _extract_pdf(file) -> str:
    from PyPDF2 import PdfReader

    raw = file.read() if hasattr(file, 'read') else file
    reader = PdfReader(io.BytesIO(raw))

    parts: list[str] = []
    for page in reader.pages:
        text = page.extract_text()
        if text:
            parts.append(text.strip())

    return '\n\n'.join(parts)
