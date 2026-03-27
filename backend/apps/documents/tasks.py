"""Celery task: extract text from uploaded documents."""
import logging
from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2, default_retry_delay=10)
def process_document_task(self, document_id: str):
    from apps.documents.models import ProjectDocument
    from apps.documents.document_service import extract_text_from_file

    try:
        doc = ProjectDocument.objects.get(id=document_id)
        doc.processing_status = ProjectDocument.ProcessingStatus.PROCESSING
        doc.save(update_fields=['processing_status'])

        result = extract_text_from_file(doc.file.path, doc.document_type)

        if result['success']:
            doc.extracted_text = result['text']
            doc.page_count = result.get('page_count')
            doc.word_count = result.get('word_count', 0)
            doc.processing_status = ProjectDocument.ProcessingStatus.COMPLETED
        else:
            doc.error_message = result.get('error', 'Extraction failed')
            doc.processing_status = ProjectDocument.ProcessingStatus.FAILED

        doc.save()
        logger.info(f"Document {document_id} processed: {doc.processing_status}")

    except Exception as exc:
        logger.error(f"Document processing failed: {exc}")
        try:
            doc = ProjectDocument.objects.get(id=document_id)
            doc.processing_status = ProjectDocument.ProcessingStatus.FAILED
            doc.error_message = str(exc)
            doc.save()
        except Exception:
            pass
        raise self.retry(exc=exc)
