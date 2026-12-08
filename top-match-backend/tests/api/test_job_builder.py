"""Job builder: custom conditions, email/resume positions, the description guardrail, and the
review step's check endpoint."""

from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.rich_text import html_to_text
from app.integrations.llm import render_human_message
from app.models import Application, ApplicationStatus
from app.services.pipeline import _JobSnapshot
from tests.api.test_jobs import JOB_BODY
from tests.api.test_pipeline import FakeCompleter, _evaluation
from tests.api.test_screening_pipeline import _apply, _job
from tests.support.conditions import yes_no_condition

JOBS = f"{settings.API_V1_STR}/jobs"


def _custom(
    field_type: str,
    importance: str,
    *,
    options: list[str] | None = None,
    knockout: dict[str, Any] | None = None,
    scoring: dict[str, Any] | None = None,
    label: str = "Do you have a valid driving licence?",
) -> dict[str, Any]:
    field: dict[str, Any] = {
        "id": str(uuid4()),
        "type": field_type,
        "label": label,
        "required": True,
        "condition": {"preset": "custom", "importance": importance, "summary": label},
    }
    if options is not None:
        field["options"] = options
    if knockout is not None:
        field["knockout"] = knockout
    if scoring is not None:
        field["scoring"] = scoring
    return field


def _question(label: str = "Portfolio link") -> dict[str, Any]:
    return {"id": str(uuid4()), "type": "text", "label": label, "required": False}


# --- custom conditions -----------------------------------------------------------------


async def test_custom_choice_must_condition_is_accepted(client: AsyncClient) -> None:
    field = _custom(
        "radio",
        "must",
        options=["Yes", "No"],
        knockout={"reason": "No driving licence", "allowed_values": ["Yes"]},
    )

    job = await _job(client, [field])

    stored = job["form_fields"][0]
    assert stored["condition"]["preset"] == "custom"
    assert stored["knockout"]["allowed_values"] == ["Yes"]


async def test_custom_number_condition_accepts_a_maximum(client: AsyncClient) -> None:
    field = _custom(
        "number",
        "must",
        label="How many days a week can you commute?",
        knockout={"reason": "Cannot commute often enough", "min": 3},
    )

    job = await _job(client, [{**field, "integer_only": True}])

    assert job["form_fields"][0]["knockout"]["min"] == 3


async def test_custom_multiple_choice_condition_can_be_preferred(client: AsyncClient) -> None:
    field = _custom(
        "checkboxes",
        "preferred",
        label="Which tools have you used?",
        options=["Figma", "Sketch", "XD"],
        scoring={"weight": 2, "option_scores": {"Figma": 1}},
    )

    job = await _job(client, [field])

    assert job["form_fields"][0]["condition"]["importance"] == "preferred"


async def test_custom_multiple_choice_condition_cannot_be_must(client: AsyncClient) -> None:
    field = _custom("checkboxes", "must", options=["A", "B"])

    response = await client.post(JOBS, json={**JOB_BODY, "form_fields": [field]})

    assert response.status_code == 422


async def test_custom_conditions_count_against_the_condition_limit(client: AsyncClient) -> None:
    fields = [
        _custom(
            "radio",
            "info",
            options=["Yes", "No"],
            label=f"Question {index}",
        )
        for index in range(11)
    ]

    response = await client.post(JOBS, json={**JOB_BODY, "form_fields": fields})

    assert response.status_code == 422
    assert "job conditions" in response.text


async def test_custom_must_condition_knocks_out_before_the_model(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    from app.services.pipeline import process_application

    field = _custom(
        "radio",
        "must",
        options=["Yes", "No"],
        knockout={"reason": "No driving licence", "allowed_values": ["Yes"]},
    )
    job = await _job(client, [field])
    application_id = await _apply(client, job, {field["id"]: "No"}, "custom@example.com")
    completer = FakeCompleter(_evaluation(90))

    await process_application(application_id, db_session, completer=completer)

    application = await db_session.get(Application, application_id)
    assert application is not None
    await db_session.refresh(application)
    assert application.status == ApplicationStatus.KNOCKED_OUT
    assert completer.calls == 0


# --- email and resume: order and wording --------------------------------------------------------


def _positions(job: dict[str, Any]) -> tuple[int, int]:
    standard = job["standard_fields"]
    return standard["email"]["position"], standard["resume"]["position"]


async def test_email_and_resume_default_to_the_top(client: AsyncClient) -> None:
    job = await _job(client, [_question()])

    assert job["standard_fields"] == {
        "email": {"position": 0, "label": None, "help_text": None},
        "resume": {"position": 1, "label": None, "help_text": None},
    }


async def test_order_and_wording_are_saved_and_shown_publicly(client: AsyncClient) -> None:
    fields = [_question("First"), _auth_condition(), _question("Second")]
    standard = {
        "email": {"position": 3, "label": "  Work email  ", "help_text": ""},
        "resume": {"position": 1, "help_text": "Your latest CV"},
    }
    response = await client.post(
        JOBS, json={**JOB_BODY, "form_fields": fields, "standard_fields": standard}
    )
    assert response.status_code == 201, response.text
    job = response.json()

    public = (await client.get(f"{settings.API_V1_STR}/public/jobs/{job['public_slug']}")).json()

    assert _positions(job) == (3, 1)
    assert job["standard_fields"]["email"]["label"] == "Work email"
    assert job["standard_fields"]["email"]["help_text"] is None
    # The recruiter's order is kept: conditions are not moved to the top.
    assert [item["id"] for item in public["form_fields"]] == [field["id"] for field in fields]
    assert public["standard_fields"] == job["standard_fields"]


async def test_positions_past_the_end_are_clamped(client: AsyncClient) -> None:
    standard = {"email": {"position": 5}, "resume": {"position": 9}}
    response = await client.post(
        JOBS,
        json={
            **JOB_BODY,
            "form_fields": [_question(), _auth_condition()],
            "standard_fields": standard,
        },
    )

    # Two fields plus email and resume: the last index is 3.
    assert _positions(response.json()) == (3, 3)


async def test_standard_fields_reject_unknown_keys(client: AsyncClient) -> None:
    standard = {"email": {"position": 0, "required": False}}
    response = await client.post(JOBS, json={**JOB_BODY, "standard_fields": standard})

    assert response.status_code == 422


async def test_standard_field_wording_is_guardrailed(client: AsyncClient) -> None:
    standard = {"email": {"position": 0}, "resume": {"position": 1, "label": "Resume and age"}}
    response = await client.post(JOBS, json={**JOB_BODY, "standard_fields": standard})

    assert response.status_code == 422
    assert [item["target"] for item in response.json()["guardrail_errors"]] == ["resume"]


async def test_standard_fields_lock_with_the_form(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    job = await _job(client, [_question()])
    await _apply(client, job, {}, "first@example.com")

    standard = {"email": {"position": 1}, "resume": {"position": 0}}
    response = await client.patch(f"{JOBS}/{job['id']}", json={"standard_fields": standard})

    assert response.status_code == 409


def _auth_condition() -> dict[str, Any]:
    return yes_no_condition("work_authorization", "must", "Can you legally work in Pakistan?")


# --- description guardrail and plain-text prompt ----------------------------------------


async def test_description_is_checked_by_the_guardrail(client: AsyncClient) -> None:
    response = await client.post(
        JOBS,
        json={**JOB_BODY, "description": "<p>We want <strong>female</strong> candidates only</p>"},
    )

    assert response.status_code == 422
    [error] = response.json()["guardrail_errors"]
    assert (error["target"], error["category"]) == ("description", "gender")


async def test_blocked_description_edit_is_rejected(client: AsyncClient) -> None:
    job = await _job(client, [])

    response = await client.patch(
        f"{JOBS}/{job['id']}", json={"description": "Male candidates preferred"}
    )

    assert response.status_code == 422


def test_html_description_becomes_plain_text() -> None:
    html = "<h2>About</h2><p>Build &amp; ship</p><ul><li><p>APIs</p></li><li>Queues</li></ul>"

    assert html_to_text(html) == "About\n\nBuild & ship\n\n- APIs\n\n- Queues"


def test_prompt_sends_the_description_as_plain_text() -> None:
    job = _JobSnapshot("Engineer", "<p>Build <em>fast</em> APIs</p>", "- Python")

    message = render_human_message(job, "resume")

    assert "Job description:\nBuild fast APIs\n" in message
    assert "<p>" not in message


# --- check endpoint -------------------------------------------------------------------


async def test_check_reports_warnings_and_blocks_without_saving(client: AsyncClient) -> None:
    graduation = {
        "id": str(uuid4()),
        "type": "number",
        "label": "Graduation year",
        "required": True,
        "integer_only": True,
        "knockout": {"reason": "Graduated too early", "min": 2015},
    }
    body = {**JOB_BODY, "requirements": "Age 25-35", "form_fields": [graduation]}

    response = await client.post(f"{JOBS}/check", json=body)

    assert response.status_code == 200
    result = response.json()
    assert [item["field_id"] for item in result["form_warnings"]] == [graduation["id"]]
    assert [(item["target"], item["category"]) for item in result["guardrail_errors"]] == [
        ("requirements", "age")
    ]
    assert (await client.get(JOBS)).json() == []


async def test_check_is_clean_for_an_ordinary_job(client: AsyncClient) -> None:
    response = await client.post(f"{JOBS}/check", json=JOB_BODY)

    assert response.json() == {"form_warnings": [], "guardrail_errors": []}


@pytest.mark.parametrize("path", ["/jobs/check"])
async def test_check_needs_a_recruiter(anonymous_client: AsyncClient, path: str) -> None:
    response = await anonymous_client.post(f"{settings.API_V1_STR}{path}", json=JOB_BODY)

    assert response.status_code == 401
