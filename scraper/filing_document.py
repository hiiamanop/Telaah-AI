import io
from typing import Any

from pypdf import PdfReader

MAX_PAGES = 200
MAX_CHARS = 200_000


def _clean_text(text: str) -> str:
    normalized = text.replace("\x00", " ").replace("\r\n", "\n").replace("\r", "\n")
    lines = [line.strip() for line in normalized.split("\n")]
    cleaned = "\n".join(lines)
    while "\n\n\n" in cleaned:
        cleaned = cleaned.replace("\n\n\n", "\n\n")
    return cleaned.strip()


def extract_pdf_pages(
    data: bytes,
    max_pages: int = MAX_PAGES,
    max_chars: int = MAX_CHARS,
) -> list[dict[str, Any]]:
    """Extract text page by page. Scanned pages yield empty text and are skipped."""
    reader = PdfReader(io.BytesIO(data))
    pages: list[dict[str, Any]] = []
    total_chars = 0

    for index, page in enumerate(reader.pages, start=1):
        if index > max_pages or total_chars >= max_chars:
            break
        try:
            text = page.extract_text() or ""
        except Exception:  # noqa: BLE001 - one bad page must not sink the document
            text = ""
        text = _clean_text(text)
        if not text:
            continue
        remaining = max_chars - total_chars
        if len(text) > remaining:
            text = text[:remaining]
        pages.append({"page": index, "text": text})
        total_chars += len(text)

    return pages


def normalize_announcement_document(
    announcement: dict[str, Any],
    pages: list[dict[str, Any]],
    source_url: str | None = None,
    unparsed: bool = False,
) -> dict[str, Any]:
    text = "\n\n".join(
        page.get("text", "") for page in pages if page.get("text")
    ).strip()
    return {
        "id": str(announcement.get("id") or announcement.get("title") or "unknown"),
        "symbol": (announcement.get("symbol") or "").upper().strip(),
        "title": (announcement.get("title") or "IDX announcement").strip(),
        "date": announcement.get("date"),
        "category": announcement.get("category"),
        "body": announcement.get("body") or "",
        "source_url": source_url or announcement.get("attachment_url") or "",
        "attachment_url": announcement.get("attachment_url"),
        "pages": pages,
        "page_count": len(pages),
        "text": text,
        "unparsed": bool(unparsed or not text),
        "source": "idx-announcement-pdf",
    }
