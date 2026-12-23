"""
The /tools generator endpoints: login gate, input validation, quota, and the
"charge only on success" rule. The DSPy generators and the image provider are
replaced with fakes, so what is under test is the router contract, not a model.

  POST /api/free-tools/video-script | thumbnail-text | youtube-description
  POST /api/free-tools/book-cover
  POST /api/free-tools/pdf-to-epub | epub-to-pdf   (upload validation only)
"""
import pytest

import app.routers.free_tools as free_tools
from app.dspy_modules.free_tool_gen import clean_thumbnail_options, clean_youtube_tags
from app.models.user import TOOL_QUOTAS

pytestmark = pytest.mark.gates

_TOPIC = "How to grow a newsletter from zero"

# endpoint -> (tool key, generator class name in the router, request body, good result)
_GENERATORS = {
    "video-script": (
        "video_script", "VideoScriptGenerator",
        {"topic": _TOPIC, "tone": "explainer", "length": "short"},
        {"video_title": "Grow It", "script_markdown": "## Scene 1 — Hook\n**Voiceover:** Hi."},
    ),
    "thumbnail-text": (
        "thumbnail_text", "ThumbnailTextGenerator",
        {"topic": _TOPIC},
        {"options": ["STOP DOING THIS", "3 BIG WINS"]},
    ),
    "youtube-description": (
        "youtube_description", "YouTubeDescriptionGenerator",
        {"topic": _TOPIC},
        {"description": "Learn how to grow a newsletter.", "tags": ["newsletter", "growth"]},
    ),
}

# The field that, when empty, means the generation produced nothing.
_REQUIRED_FIELD = {"video-script": "script_markdown", "thumbnail-text": "options", "youtube-description": "description"}


def _fake_generator(result=None, exc: Exception | None = None):
    class _Fake:
        def __init__(self, *a, **k):
            pass

        async def generate(self, **kwargs):
            if exc is not None:
                raise exc
            return dict(result)

    return _Fake


def _use(monkeypatch, endpoint, result=None, exc=None):
    _tool, cls_name, _body, good = _GENERATORS[endpoint]
    monkeypatch.setattr(free_tools, cls_name, _fake_generator(good if result is None else result, exc))


def _post(client, endpoint, user=None, auth=None, body=None):
    headers = auth(user) if user is not None else {}
    return client.post(f"/api/free-tools/{endpoint}", headers=headers, json=body or _GENERATORS[endpoint][2])


def _used(db_session, user, tool):
    db_session.refresh(user)
    return user.tool_used(tool)


# ─── Generators ─────────────────────────────────────────────────────────────

@pytest.mark.parametrize("endpoint", list(_GENERATORS))
def test_generator__anonymous__401(client, monkeypatch, endpoint):
    _use(monkeypatch, endpoint)
    assert _post(client, endpoint).status_code == 401


@pytest.mark.parametrize("endpoint", list(_GENERATORS))
def test_generator__topic_too_short__422(client, free_user, auth, monkeypatch, endpoint):
    _use(monkeypatch, endpoint)
    assert _post(client, endpoint, free_user, auth, body={"topic": "ab"}).status_code == 422


@pytest.mark.parametrize("endpoint", list(_GENERATORS))
def test_generator__success__returns_result_and_charges_one(
    client, free_user, auth, monkeypatch, db_session, endpoint
):
    tool = _GENERATORS[endpoint][0]
    _use(monkeypatch, endpoint)
    resp = _post(client, endpoint, free_user, auth)
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["used"] == 1
    assert data["limit"] == TOOL_QUOTAS[tool][1]
    assert data[_REQUIRED_FIELD[endpoint]]
    assert _used(db_session, free_user, tool) == 1


@pytest.mark.parametrize("endpoint", list(_GENERATORS))
def test_generator__model_error__502_and_not_charged(
    client, free_user, auth, monkeypatch, db_session, endpoint
):
    tool = _GENERATORS[endpoint][0]
    _use(monkeypatch, endpoint, exc=RuntimeError("model down"))
    resp = _post(client, endpoint, free_user, auth)
    assert resp.status_code == 502
    # The internal error must not leak to the client.
    assert "model down" not in resp.text
    assert _used(db_session, free_user, tool) == 0


@pytest.mark.parametrize("endpoint", list(_GENERATORS))
def test_generator__empty_result__502_and_not_charged(
    client, free_user, auth, monkeypatch, db_session, endpoint
):
    tool = _GENERATORS[endpoint][0]
    empty = {**_GENERATORS[endpoint][3], _REQUIRED_FIELD[endpoint]: [] if endpoint == "thumbnail-text" else ""}
    _use(monkeypatch, endpoint, result=empty)
    assert _post(client, endpoint, free_user, auth).status_code == 502
    assert _used(db_session, free_user, tool) == 0


@pytest.mark.parametrize("endpoint", list(_GENERATORS))
def test_generator__allowance_spent__403_free_copy_offers_upgrade(
    client, free_user, auth, monkeypatch, db_session, endpoint
):
    tool = _GENERATORS[endpoint][0]
    attr, free_limit, _paid = TOOL_QUOTAS[tool]
    setattr(free_user, attr, free_limit)
    db_session.commit()
    _use(monkeypatch, endpoint)
    resp = _post(client, endpoint, free_user, auth)
    assert resp.status_code == 403
    assert "upgrade" in resp.json()["detail"].lower()
    assert _used(db_session, free_user, tool) == free_limit


@pytest.mark.parametrize("endpoint", list(_GENERATORS))
def test_generator__paid_user_gets_paid_limit(client, paid_user, auth, monkeypatch, endpoint):
    tool = _GENERATORS[endpoint][0]
    _use(monkeypatch, endpoint)
    resp = _post(client, endpoint, paid_user, auth)
    assert resp.status_code == 200, resp.text
    assert resp.json()["limit"] == TOOL_QUOTAS[tool][2]


def test_quota__reports_every_tool(client, free_user, auth):
    resp = client.get("/api/free-tools/quota", headers=auth(free_user))
    assert resp.status_code == 200
    quotas = resp.json()["quotas"]
    assert set(quotas) == set(TOOL_QUOTAS)
    for tool, (_attr, free_limit, _paid) in TOOL_QUOTAS.items():
        assert quotas[tool] == {"used": 0, "limit": free_limit}


# ─── Book cover ─────────────────────────────────────────────────────────────

_COVER_BODY = {"description": "A cozy mystery set in a seaside bakery where the baker solves crimes."}


class _FakeImageProvider:
    def __init__(self, result="aW1hZ2U=", exc=None):
        self.result, self.exc, self.prompts = result, exc, []

    def generate(self, prompt, **kwargs):
        self.prompts.append(prompt)
        if self.exc:
            raise self.exc
        return self.result


def _use_provider(monkeypatch, provider):
    import app.services.image_gen as image_gen

    monkeypatch.setattr(image_gen, "get_image_provider", lambda: provider)


def test_book_cover__anonymous__401(client):
    assert client.post("/api/free-tools/book-cover", json=_COVER_BODY).status_code == 401


def test_book_cover__short_description__422(client, free_user, auth):
    resp = client.post("/api/free-tools/book-cover", headers=auth(free_user), json={"description": "too short"})
    assert resp.status_code == 422


def test_book_cover__success__charges_and_sends_description(
    client, free_user, auth, monkeypatch, db_session
):
    provider = _FakeImageProvider()
    _use_provider(monkeypatch, provider)
    resp = client.post("/api/free-tools/book-cover", headers=auth(free_user), json=_COVER_BODY)
    assert resp.status_code == 200, resp.text
    assert resp.json()["image_base64"] == "aW1hZ2U="
    assert resp.json()["covers_used"] == 1
    assert _COVER_BODY["description"] in provider.prompts[0]
    assert _used(db_session, free_user, "book_cover") == 1


def test_book_cover__provider_error__502_and_not_charged(
    client, free_user, auth, monkeypatch, db_session
):
    _use_provider(monkeypatch, _FakeImageProvider(exc=RuntimeError("quota exceeded")))
    resp = client.post("/api/free-tools/book-cover", headers=auth(free_user), json=_COVER_BODY)
    assert resp.status_code == 502
    assert _used(db_session, free_user, "book_cover") == 0


def test_book_cover__not_configured__503_and_not_charged(
    client, free_user, auth, monkeypatch, db_session
):
    _use_provider(monkeypatch, None)
    resp = client.post("/api/free-tools/book-cover", headers=auth(free_user), json=_COVER_BODY)
    assert resp.status_code == 503
    assert _used(db_session, free_user, "book_cover") == 0


# ─── Ebook converter upload checks ──────────────────────────────────────────

@pytest.mark.parametrize("endpoint,good_name,bad_name", [
    ("pdf-to-epub", "book.pdf", "book.epub"),
    ("epub-to-pdf", "book.epub", "book.pdf"),
])
def test_converter__anonymous__401(client, endpoint, good_name, bad_name):
    resp = client.post(f"/api/free-tools/{endpoint}", files={"file": (good_name, b"data")})
    assert resp.status_code == 401


@pytest.mark.parametrize("endpoint,good_name,bad_name", [
    ("pdf-to-epub", "book.pdf", "book.epub"),
    ("epub-to-pdf", "book.epub", "book.pdf"),
])
def test_converter__wrong_extension__400(client, free_user, auth, endpoint, good_name, bad_name):
    resp = client.post(f"/api/free-tools/{endpoint}", headers=auth(free_user), files={"file": (bad_name, b"data")})
    assert resp.status_code == 400


@pytest.mark.parametrize("endpoint,good_name,bad_name", [
    ("pdf-to-epub", "book.pdf", "book.epub"),
    ("epub-to-pdf", "book.epub", "book.pdf"),
])
def test_converter__empty_file__400(client, free_user, auth, endpoint, good_name, bad_name):
    resp = client.post(f"/api/free-tools/{endpoint}", headers=auth(free_user), files={"file": (good_name, b"")})
    assert resp.status_code == 400


@pytest.mark.parametrize("endpoint,good_name,bad_name", [
    ("pdf-to-epub", "book.pdf", "book.epub"),
    ("epub-to-pdf", "book.epub", "book.pdf"),
])
def test_converter__corrupt_file__422_not_500(client, free_user, auth, endpoint, good_name, bad_name):
    resp = client.post(
        f"/api/free-tools/{endpoint}", headers=auth(free_user),
        files={"file": (good_name, b"this is not really a " + good_name.encode())},
    )
    assert resp.status_code == 422, resp.text


# ─── Output cleanup ─────────────────────────────────────────────────────────

def test_clean_thumbnail_options__strips_numbering_quotes_and_duplicates():
    raw = ["1. STOP DOING THIS.", '"3 Big Wins"', "- stop doing this", "", "Why?"]
    assert clean_thumbnail_options(raw) == ["STOP DOING THIS", "3 Big Wins", "Why"]


def test_clean_thumbnail_options__accepts_a_single_string():
    assert clean_thumbnail_options("ONE, TWO\nTHREE") == ["ONE", "TWO", "THREE"]


def test_clean_youtube_tags__lowercase_unique_no_hash():
    assert clean_youtube_tags(["#Marketing", "marketing", "2) Email Tips", " ", "SEO"]) == [
        "marketing", "email tips", "seo",
    ]


def test_cleaners__none_is_empty():
    assert clean_thumbnail_options(None) == []
    assert clean_youtube_tags(None) == []
