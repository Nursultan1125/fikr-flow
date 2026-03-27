"""Text extraction service for PDF, DOCX, and TXT files."""
import logging
import os

logger = logging.getLogger(__name__)


def extract_text_from_file(file_path: str, document_type: str) -> dict:
    """
    Extract plain text from a document file.
    Returns {'success': bool, 'text': str, 'page_count': int|None, 'word_count': int}
    """
    try:
        if document_type == 'pdf':
            return _extract_pdf(file_path)
        elif document_type in ('docx', 'doc'):
            return _extract_docx(file_path)
        elif document_type == 'txt':
            return _extract_txt(file_path)
        else:
            return _extract_txt(file_path)
    except Exception as e:
        logger.error(f"Text extraction failed for {file_path}: {e}")
        return {'success': False, 'error': str(e), 'text': '', 'page_count': None, 'word_count': 0}


def _extract_pdf(file_path: str) -> dict:
    try:
        import fitz  # PyMuPDF
        doc = fitz.open(file_path)
        pages = []
        for page in doc:
            pages.append(page.get_text())
        text = '\n\n'.join(pages)
        doc.close()
        return {
            'success': True,
            'text': text,
            'page_count': len(pages),
            'word_count': len(text.split()),
        }
    except ImportError:
        logger.warning("PyMuPDF not installed, trying pdfplumber fallback")
        return _extract_pdf_fallback(file_path)


def _extract_pdf_fallback(file_path: str) -> dict:
    try:
        import pdfplumber
        with pdfplumber.open(file_path) as pdf:
            pages = [page.extract_text() or '' for page in pdf.pages]
        text = '\n\n'.join(pages)
        return {
            'success': True,
            'text': text,
            'page_count': len(pages),
            'word_count': len(text.split()),
        }
    except Exception as e:
        return {'success': False, 'error': str(e), 'text': '', 'page_count': None, 'word_count': 0}


def _extract_docx(file_path: str) -> dict:
    try:
        from docx import Document
        doc = Document(file_path)
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        # Also extract tables
        for table in doc.tables:
            for row in table.rows:
                row_text = ' | '.join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_text:
                    paragraphs.append(row_text)
        text = '\n\n'.join(paragraphs)
        return {
            'success': True,
            'text': text,
            'page_count': None,
            'word_count': len(text.split()),
        }
    except Exception as e:
        return {'success': False, 'error': str(e), 'text': '', 'page_count': None, 'word_count': 0}


def _extract_txt(file_path: str) -> dict:
    try:
        with open(file_path, 'r', encoding='utf-8', errors='replace') as f:
            text = f.read()
        return {
            'success': True,
            'text': text,
            'page_count': None,
            'word_count': len(text.split()),
        }
    except Exception as e:
        return {'success': False, 'error': str(e), 'text': '', 'page_count': None, 'word_count': 0}
