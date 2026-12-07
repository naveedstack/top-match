from dataclasses import dataclass
from types import SimpleNamespace
from uuid import uuid4

import pytest
from google.genai.errors import ClientError, ServerError
from langchain_google_genai.chat_models import (
    GoogleAPIError,
    GoogleModelNotFoundError,
    GoogleRateLimitError,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    EvaluationFailedError,
    ModelRateLimitedError,
    ModelUnavailableError,
)
from app.integrations.llm import GeminiEvaluationCompleter, LLMCompletion
from app.models import Application, ApplicationStatus, Evaluation, Job, JobStatus, Recruiter
from app.prompts.evaluation import PROMPT_VERSION
from app.repositories import evaluations as evaluations_repo
from app.schemas.evaluation import Citation, EvaluationResult, ModelEvaluation
from app.services.evaluation import evaluate, save_evaluation

RESUME = (
    "Senior software engineer with eight years of Python. "
    "Built production HTTP APIs in FastAPI. "
    "Designed PostgreSQL schemas for high-volume applications."
)

QUOTE = "Built production HTTP APIs in FastAPI."

# Tests that count retries pin one model, so fallbacks configured in .env do not apply.
ONE_MODEL = ("gemini-primary",)
TWO_MODELS = ("gemini-primary", "gemini-fallback")


@dataclass
class DummyJob:
    title: str = "Senior Backend Engineer"
    description: str = "Build the screening API."
    requirements: str = "Python, FastAPI, PostgreSQL"


class FakeCompleter:
    def __init__(self, evaluation: ModelEvaluation) -> None:
        self.evaluation = evaluation
        self.calls = 0

    async def complete(self, job: DummyJob, resume_text: str) -> LLMCompletion:
        self.calls += 1
        return LLMCompletion(
            evaluation=self.evaluation,
            model_name="fake-model",
            latency_ms=12,
            input_tokens=8,
            output_tokens=4,
        )


def _resume_evaluation(**overrides: object) -> ModelEvaluation:
    body: dict[str, object] = {
        "is_resume": True,
        "refusal_reason": None,
        "score": 88,
        "key_strengths": ["FastAPI production APIs"],
        "missing_requirements": [],
        "citations": [Citation(claim="Uses FastAPI", quote=QUOTE)],
        "injection_suspected": False,
    }
    body.update(overrides)
    return ModelEvaluation.model_validate(body)


async def test_citation_matches_whitespace_and_case() -> None:
    evaluation = _resume_evaluation(
        citations=[
            Citation(claim="Uses FastAPI", quote="  built   PRODUCTION http apis in fastapi.  ")
        ]
    )
    result = await evaluate(DummyJob(), RESUME, completer=FakeCompleter(evaluation))

    assert len(result.citations) == 1
    assert result.needs_review is False


async def test_invented_quotes_are_dropped_and_flagged() -> None:
    evaluation = _resume_evaluation(
        citations=[
            Citation(claim="Uses FastAPI", quote=QUOTE),
            Citation(claim="Rust expert", quote="Rewrote the kernel in Rust"),
            Citation(claim="Go microservices", quote="Led a Go platform rewrite"),
        ]
    )
    result = await evaluate(DummyJob(), RESUME, completer=FakeCompleter(evaluation))

    assert result.citations_submitted == 3
    assert result.citations == [Citation(claim="Uses FastAPI", quote=QUOTE)]
    assert result.needs_review is True


async def test_empty_text_refuses_without_llm() -> None:
    fake = FakeCompleter(_resume_evaluation())
    result = await evaluate(DummyJob(), "too short", completer=fake)

    assert fake.calls == 0
    assert result.is_resume is False
    assert result.score is None
    assert result.refusal_reason is not None
    assert result.prompt_version == PROMPT_VERSION


async def test_non_resume_has_no_score() -> None:
    evaluation = ModelEvaluation(
        is_resume=False,
        refusal_reason="This is a restaurant menu",
        score=91,
        key_strengths=["Should be dropped"],
        missing_requirements=["Should be dropped"],
        citations=[Citation(claim="ignored", quote=QUOTE)],
        injection_suspected=False,
    )
    result = await evaluate(DummyJob(), RESUME, completer=FakeCompleter(evaluation))

    assert result.is_resume is False
    assert result.score is None
    assert result.key_strengths == []
    assert result.missing_requirements == []
    assert result.citations == []
    assert result.citations_submitted == 1
    assert result.refusal_reason == "This is a restaurant menu"


async def test_injection_caps_score_and_flags_review() -> None:
    evaluation = _resume_evaluation(score=97, injection_suspected=True)
    result = await evaluate(DummyJob(), RESUME, completer=FakeCompleter(evaluation))

    assert result.score == 40
    assert result.injection_suspected is True
    assert result.needs_review is True


class RecordedSleep:
    def __init__(self) -> None:
        self.waits: list[float] = []

    async def __call__(self, seconds: float) -> None:
        self.waits.append(seconds)


def _completion() -> tuple[ModelEvaluation, SimpleNamespace]:
    return (
        _resume_evaluation(),
        SimpleNamespace(usage_metadata={"input_tokens": 3, "output_tokens": 2}),
    )


def _rate_limited(retry_delay: str | None) -> GoogleRateLimitError:
    """A 429 as langchain-google-genai raises it, with Gemini's RetryInfo when given."""
    details = (
        []
        if retry_delay is None
        else [{"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": retry_delay}]
    )
    body = {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "quota", "details": details}
    error = GoogleRateLimitError("rate limited")
    error.__cause__ = ClientError(429, {"error": body})
    return error


def _overloaded() -> GoogleAPIError:
    """Gemini's 503 "high demand" as langchain-google-genai raises it."""
    body = {"code": 503, "status": "UNAVAILABLE", "message": "high demand"}
    error = GoogleAPIError(code=503, response_json={"error": body})
    error.__cause__ = ServerError(503, {"error": body})
    return error


async def test_overloaded_model_falls_back_to_the_next() -> None:
    calls: list[str] = []

    async def primary_overloaded(
        model: str, _human: str
    ) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls.append(model)
        if model == "gemini-primary":
            raise _overloaded()
        return _completion()

    sleep = RecordedSleep()
    completer = GeminiEvaluationCompleter(invoke=primary_overloaded, sleep=sleep, models=TWO_MODELS)
    completion = await completer.complete(DummyJob(), RESUME)

    assert calls == ["gemini-primary"] * settings.LLM_MAX_ATTEMPTS + ["gemini-fallback"]
    assert completion.model_name == "gemini-fallback"
    assert completion.evaluation.score == 88


async def test_daily_quota_moves_to_fallback_without_waiting() -> None:
    calls: list[str] = []

    async def primary_out_of_quota(
        model: str, _human: str
    ) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls.append(model)
        if model == "gemini-primary":
            raise _rate_limited("72093s")
        return _completion()

    sleep = RecordedSleep()
    completer = GeminiEvaluationCompleter(
        invoke=primary_out_of_quota, sleep=sleep, models=TWO_MODELS
    )
    completion = await completer.complete(DummyJob(), RESUME)

    assert calls == ["gemini-primary", "gemini-fallback"]
    assert sleep.waits == []
    assert completion.model_name == "gemini-fallback"


async def test_retired_model_moves_to_fallback_at_once() -> None:
    calls: list[str] = []

    async def primary_gone(model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls.append(model)
        if model == "gemini-primary":
            raise GoogleModelNotFoundError("no longer available")
        return _completion()

    completer = GeminiEvaluationCompleter(
        invoke=primary_gone, sleep=RecordedSleep(), models=TWO_MODELS
    )
    completion = await completer.complete(DummyJob(), RESUME)

    assert calls == ["gemini-primary", "gemini-fallback"]
    assert completion.model_name == "gemini-fallback"


async def test_every_model_overloaded_reports_model_unavailable() -> None:
    async def overloaded(_model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        raise _overloaded()

    completer = GeminiEvaluationCompleter(
        invoke=overloaded, sleep=RecordedSleep(), models=TWO_MODELS
    )
    with pytest.raises(ModelUnavailableError):
        await completer.complete(DummyJob(), RESUME)


async def test_overloaded_then_out_of_quota_reports_model_unavailable() -> None:
    async def busy_then_quota(model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        if model == "gemini-primary":
            raise _overloaded()
        raise _rate_limited("72093s")

    completer = GeminiEvaluationCompleter(
        invoke=busy_then_quota, sleep=RecordedSleep(), models=TWO_MODELS
    )
    with pytest.raises(ModelUnavailableError):
        await completer.complete(DummyJob(), RESUME)


async def test_other_failures_stay_scoring_failed_after_fallbacks() -> None:
    async def broken(_model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        raise TimeoutError("still down")

    completer = GeminiEvaluationCompleter(invoke=broken, sleep=RecordedSleep(), models=TWO_MODELS)
    with pytest.raises(EvaluationFailedError) as raised:
        await completer.complete(DummyJob(), RESUME)

    assert type(raised.value) is EvaluationFailedError


def test_models_put_the_primary_first_and_skip_duplicates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "GEMINI_MODEL", "gemini-a")
    monkeypatch.setattr(
        settings, "GEMINI_FALLBACK_MODELS", ["gemini-b", "gemini-a", " ", "gemini-b"]
    )

    assert GeminiEvaluationCompleter().models() == ["gemini-a", "gemini-b"]


async def test_retries_then_succeeds() -> None:
    calls = {"n": 0}

    async def fail_twice(_model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls["n"] += 1
        if calls["n"] < 3:
            raise TimeoutError("transient")
        return _completion()

    sleep = RecordedSleep()
    completer = GeminiEvaluationCompleter(invoke=fail_twice, sleep=sleep, models=ONE_MODEL)
    completion = await completer.complete(DummyJob(), RESUME)

    assert calls["n"] == 3
    assert len(sleep.waits) == 2
    assert completion.evaluation.score == 88
    assert completion.input_tokens == 3
    assert completion.output_tokens == 2


async def test_exhausted_retries_raise_evaluation_failed() -> None:
    calls = {"n": 0}

    async def always_fail(_model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls["n"] += 1
        raise TimeoutError("still down")

    completer = GeminiEvaluationCompleter(
        invoke=always_fail, sleep=RecordedSleep(), models=ONE_MODEL
    )
    with pytest.raises(EvaluationFailedError) as raised:
        await completer.complete(DummyJob(), RESUME)

    assert calls["n"] == settings.LLM_MAX_ATTEMPTS
    assert not isinstance(raised.value, ModelRateLimitedError)


async def test_daily_quota_fails_at_once() -> None:
    calls = {"n": 0}

    async def quota(_model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls["n"] += 1
        raise _rate_limited("72093s")

    sleep = RecordedSleep()
    with pytest.raises(ModelRateLimitedError):
        await GeminiEvaluationCompleter(invoke=quota, sleep=sleep, models=ONE_MODEL).complete(
            DummyJob(), RESUME
        )

    assert calls["n"] == 1
    assert sleep.waits == []


async def test_short_rate_limit_waits_as_asked_then_succeeds() -> None:
    calls = {"n": 0}

    async def limited_once(_model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls["n"] += 1
        if calls["n"] == 1:
            raise _rate_limited("7s")
        return _completion()

    sleep = RecordedSleep()
    completer = GeminiEvaluationCompleter(invoke=limited_once, sleep=sleep, models=ONE_MODEL)
    completion = await completer.complete(DummyJob(), RESUME)

    assert calls["n"] == 2
    assert sleep.waits == [8.0]
    assert completion.evaluation.score == 88


async def test_rate_limit_without_retry_info_backs_off_then_reports_the_limit() -> None:
    calls = {"n": 0}

    async def limited(_model: str, _human: str) -> tuple[ModelEvaluation, SimpleNamespace]:
        calls["n"] += 1
        raise _rate_limited(None)

    sleep = RecordedSleep()
    with pytest.raises(ModelRateLimitedError):
        await GeminiEvaluationCompleter(invoke=limited, sleep=sleep, models=ONE_MODEL).complete(
            DummyJob(), RESUME
        )

    assert calls["n"] == settings.LLM_MAX_ATTEMPTS
    assert len(sleep.waits) == settings.LLM_MAX_ATTEMPTS - 1


async def test_save_evaluation_round_trips_jsonb(
    db_session: AsyncSession, recruiter: Recruiter
) -> None:
    job = Job(
        recruiter_id=recruiter.id,
        title="Senior Backend Engineer",
        description="Build APIs",
        requirements="Python, FastAPI, PostgreSQL",
        public_slug=uuid4().hex[:12],
        status=JobStatus.OPEN,
    )
    db_session.add(job)
    await db_session.flush()
    application = Application(
        job_id=job.id,
        email="candidate@example.com",
        status=ApplicationStatus.RECEIVED,
    )
    db_session.add(application)
    await db_session.flush()

    result = EvaluationResult(
        is_resume=True,
        refusal_reason=None,
        score=88,
        key_strengths=["FastAPI production APIs"],
        missing_requirements=["Redis"],
        citations=[Citation(claim="Uses FastAPI", quote=QUOTE)],
        injection_suspected=False,
        needs_review=False,
        citations_submitted=1,
        model_name="fake-model",
        prompt_version=PROMPT_VERSION,
        latency_ms=12,
        input_tokens=8,
        output_tokens=4,
    )
    saved = await save_evaluation(db_session, application.id, result)
    loaded = await evaluations_repo.get_by_application_id(db_session, application.id)

    assert loaded is not None
    assert loaded.id == saved.id
    assert loaded.score == 88
    assert loaded.key_strengths == ["FastAPI production APIs"]
    assert loaded.missing_requirements == ["Redis"]
    assert loaded.citations == [{"claim": "Uses FastAPI", "quote": QUOTE}]
    assert loaded.is_resume is True
    assert loaded.needs_review is False
    assert isinstance(loaded, Evaluation)
