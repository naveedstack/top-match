"""How the pipeline behaves when OCR, storage or the model misbehaves."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from httpx import AsyncClient
from pypdfium2 import PdfiumError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    EvaluationFailedError,
    ModelRateLimitedError,
    ModelUnavailableError,
)
from app.integrations import storage
from app.integrations.llm import JobLike, LLMCompletion
from app.models import ApplicationStatus, PhaseOutcome, ScreeningPhase
from app.repositories import applications as applications_repo
from app.services.ingestion import IngestionResult
from app.services.pipeline import process_application, recover_stuck_applications
from tests.api.test_applications import _apply
from tests.api.test_jobs import _create_job
from tests.api.test_pipeline import RESUME_TEXT, FakeCompleter, _evaluation


@pytest.fixture
def fake_ocr(monkeypatch: pytest.MonkeyPatch) -> None:
    async def _extract(_pdf_bytes: bytes) -> IngestionResult:
        return IngestionResult(text=RESUME_TEXT, page_count=1, duration_ms=1, too_empty=False)

    monkeypatch.setattr("app.services.pipeline.extract_text", _extract)


class RaisingCompleter:
    def __init__(self, error: EvaluationFailedError) -> None:
        self.error = error

    async def complete(self, job: JobLike, resume_text: str) -> LLMCompletion:
        raise self.error


async def _applied(client: AsyncClient, email: str = "candidate@example.com") -> UUID:
    job = await _create_job(client)
    response = await _apply(client, str(job["public_slug"]), email=email)
    assert response.status_code == 202
    return UUID(response.json()["id"])


async def test_ocr_crash_marks_unreadable_instead_of_sticking(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _crash(_data: bytes) -> list[object]:
        raise PdfiumError("Failed to render page")

    monkeypatch.setattr("app.services.ingestion.pdf_lib.render_pages", _crash)
    application_id = await _applied(client)
    completer = FakeCompleter(_evaluation(80))

    await process_application(application_id, db_session, completer=completer)

    application = await applications_repo.get_by_id(db_session, application_id)
    assert application is not None
    assert application.status == ApplicationStatus.FAILED
    assert application.stop_code == "unreadable"
    assert completer.calls == 0
    resume_run = application.phase_results[-1]
    assert resume_run.phase == ScreeningPhase.RESUME
    assert resume_run.evidence == {"error": "PdfiumError"}


@pytest.mark.usefixtures("fake_ocr")
async def test_one_broken_application_does_not_block_the_sweep(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    job = await _create_job(client)
    slug = str(job["public_slug"])
    broken_id = UUID((await _apply(client, slug, email="broken@example.com")).json()["id"])
    healthy_id = UUID((await _apply(client, slug, email="healthy@example.com")).json()["id"])
    broken = await applications_repo.get_by_id(db_session, broken_id)
    healthy = await applications_repo.get_by_id(db_session, healthy_id)
    assert broken is not None and healthy is not None
    for application in (broken, healthy):
        application.created_at = datetime.now(UTC) - timedelta(minutes=10)
    await db_session.commit()

    original_get = storage.get
    broken_key = broken.resume_storage_key

    async def _flaky_get(key: str) -> bytes:
        if key == broken_key:
            raise RuntimeError("storage unavailable")
        return await original_get(key)

    monkeypatch.setattr("app.services.pipeline.storage.get", _flaky_get)

    await recover_stuck_applications(db_session, completer=FakeCompleter(_evaluation(75)))

    recovered = await applications_repo.get_by_id(db_session, healthy_id)
    assert recovered is not None
    assert recovered.status == ApplicationStatus.SCORED
    # A storage error is transient: the row stays queued for the next sweep.
    still_queued = await applications_repo.get_by_id(db_session, broken_id)
    assert still_queued is not None
    assert still_queued.status == ApplicationStatus.PROCESSING


@pytest.mark.usefixtures("fake_ocr")
async def test_stale_run_does_not_overwrite_a_finished_result(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """The stuck sweep re-runs an application while the first run is still calling the model.

    Whichever run finishes second must not replace the first run's result.
    """
    application_id = await _applied(client)

    class SlowThenFailing:
        async def complete(self, job: JobLike, resume_text: str) -> LLMCompletion:
            # While this run waits on the model, a second run finishes the application.
            await process_application(
                application_id,
                db_session,
                reclaim_processing=True,
                completer=FakeCompleter(_evaluation(90)),
            )
            raise EvaluationFailedError

    await process_application(application_id, db_session, completer=SlowThenFailing())

    application = await applications_repo.get_by_id(db_session, application_id)
    assert application is not None
    assert application.status == ApplicationStatus.SCORED
    assert application.score == 90
    assert application.stop_code is None
    resume_runs = [r for r in application.phase_results if r.phase == ScreeningPhase.RESUME]
    assert [r.outcome for r in resume_runs] == [PhaseOutcome.PASS]


@pytest.mark.usefixtures("fake_ocr")
async def test_resume_phase_heartbeat_keeps_the_run_claimed(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "PROCESSING_HEARTBEAT_SECONDS", 0.01)
    touched: list[UUID] = []

    async def _touch(_session: AsyncSession, application_id: UUID) -> bool:
        touched.append(application_id)
        return True

    monkeypatch.setattr("app.services.pipeline.applications_repo.touch_processing", _touch)
    application_id = await _applied(client)

    class SlowCompleter(FakeCompleter):
        async def complete(self, job: JobLike, resume_text: str) -> LLMCompletion:
            await asyncio.sleep(0.1)
            return await super().complete(job, resume_text)

    await process_application(application_id, db_session, completer=SlowCompleter(_evaluation(70)))

    assert touched and set(touched) == {application_id}
    application = await applications_repo.get_by_id(db_session, application_id)
    assert application is not None
    assert application.status == ApplicationStatus.SCORED


async def test_touch_processing_only_refreshes_processing_rows(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    application_id = await _applied(client)
    long_ago = datetime.now(UTC) - timedelta(hours=1)
    application = await applications_repo.get_by_id(db_session, application_id)
    assert application is not None
    application.processing_started_at = long_ago
    await db_session.commit()

    assert await applications_repo.touch_processing(db_session, application_id) is False

    application.status = ApplicationStatus.PROCESSING
    await db_session.commit()
    assert await applications_repo.touch_processing(db_session, application_id) is True
    refreshed = await applications_repo.get_by_id(
        db_session, application_id, populate_existing=True
    )
    assert refreshed is not None
    assert refreshed.processing_started_at is not None
    assert refreshed.processing_started_at > long_ago


@pytest.mark.usefixtures("fake_ocr")
async def test_model_usage_limit_has_its_own_reason(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    application_id = await _applied(client)
    error = ModelRateLimitedError()
    error.__cause__ = RuntimeError("GoogleRateLimitError stand-in")

    await process_application(application_id, db_session, completer=RaisingCompleter(error))

    detail = await client.get(f"{settings.API_V1_STR}/applications/{application_id}")
    body = detail.json()
    assert body["status"] == "failed"
    assert body["stop_code"] == "rate_limited"
    assert "usage limit" in body["stop_reason"]
    application = await applications_repo.get_by_id(db_session, application_id)
    assert application is not None
    assert application.phase_results[-1].evidence["error"] == "RuntimeError"
    # The OCR text is kept so a retry, or the recruiter, can use it.
    assert application.extracted_text == RESUME_TEXT


@pytest.mark.usefixtures("fake_ocr")
async def test_overloaded_model_has_its_own_reason(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    application_id = await _applied(client)
    error = ModelUnavailableError()
    error.__cause__ = RuntimeError("GoogleAPIError stand-in")

    await process_application(application_id, db_session, completer=RaisingCompleter(error))

    detail = await client.get(f"{settings.API_V1_STR}/applications/{application_id}")
    body = detail.json()
    assert body["status"] == "failed"
    assert body["stop_code"] == "model_unavailable"
    assert "overloaded" in body["stop_reason"]
