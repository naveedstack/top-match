import shutil

import pytest
from pypdfium2 import PdfBitmap, PdfPage
from reportlab.lib.pagesizes import letter

from app.core.config import settings
from app.integrations.pdf import render_pages, render_scale
from app.services.ingestion import extract_text
from tests.support.pdfs import (
    HIDDEN_INJECTION_TEXT,
    VISIBLE_RESUME_TEXT,
    blank_pdf,
    injection_pdf,
    simple_pdf,
)

pytestmark = pytest.mark.skipif(
    shutil.which("tesseract") is None,
    reason="tesseract binary is not installed",
)


async def test_extracts_visible_resume_text() -> None:
    result = await extract_text(simple_pdf(VISIBLE_RESUME_TEXT))
    text = result.text.lower()

    assert "fastapi" in text
    assert "backend" in text
    assert result.page_count == 1
    assert result.too_empty is False


async def test_hidden_white_text_is_not_extracted() -> None:
    result = await extract_text(injection_pdf())
    text = result.text.lower()

    assert "fastapi" in text
    assert HIDDEN_INJECTION_TEXT.lower() not in text


async def test_blank_pdf_is_too_empty() -> None:
    result = await extract_text(blank_pdf())

    assert result.too_empty is True
    assert len(result.text) < 40


def test_letter_page_renders_at_full_dpi() -> None:
    assert render_scale(*letter) == settings.OCR_DPI / 72


def test_oversized_page_is_rendered_within_the_pixel_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    rendered: list[tuple[int, int]] = []
    original = PdfPage.render

    def spy(self: PdfPage, **kwargs: object) -> PdfBitmap:
        bitmap = original(self, **kwargs)
        rendered.append((bitmap.width, bitmap.height))
        return bitmap

    monkeypatch.setattr(PdfPage, "render", spy)

    # 100 x 100 inches: a valid PDF that needs ~2.5 GB if rendered at full DPI first.
    images = render_pages(simple_pdf(pagesize=(7200, 7200)))

    width, height = rendered[0]
    assert width * height <= settings.OCR_MAX_PAGE_PIXELS * 1.01
    assert images[0].size == (width, height)
