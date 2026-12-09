"""Unit and endpoint tests for the English conversation partner backend."""

from __future__ import annotations

import asyncio
import base64
from types import SimpleNamespace
from typing import Any, List, Optional, Tuple
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from app.main import create_app, get_llm_service, get_tts_service
from app.prompts import SYSTEM_PROMPT
from app.schemas import ChatMessage
from app.services.llm import GroqConversationService, LLMServiceError
from app.services.tts import EdgeTTSService, TTSServiceError


class StubLLMService:
    """Deterministic stub for GroqConversationService."""

    def __init__(self, reply: str = "Oh nice, I'm glad to hear that! What did you do next?") -> None:
        self.reply = reply
        self.calls: list[tuple[str, list[ChatMessage]]] = []
        self.model = "llama-3.3-70b-versatile"
        self.is_configured = True

    async def generate_reply(
        self,
        user_message: str,
        history: list[ChatMessage],
        mode: str = "english",
    ) -> str:
        self.calls.append((user_message, list(history), mode))
        return self.reply


class StubTTSService:
    """Deterministic stub for EdgeTTSService."""

    def __init__(self, raw_audio: bytes = b"fake-mp3-bytes") -> None:
        self.raw_audio = raw_audio
        self.calls: list[tuple[str, str]] = []

    async def synthesize_mp3_base64(self, text: str, voice: str) -> str:
        self.calls.append((text, voice))
        return base64.b64encode(self.raw_audio).decode("ascii")


def make_test_client(
    llm_stub: Optional[Any] = None,
    tts_stub: Optional[Any] = None,
) -> Tuple[TestClient, Any, Any]:
    """Create a FastAPI TestClient with overridden LLM and TTS services."""
    application = create_app()
    llm = llm_stub or StubLLMService()
    tts = tts_stub or StubTTSService()
    application.dependency_overrides[get_llm_service] = lambda: llm
    application.dependency_overrides[get_tts_service] = lambda: tts
    return TestClient(application), llm, tts


def test_health_and_voices_endpoints() -> None:
    client, _, _ = make_test_client()
    with client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json() == {
            "status": "ok",
            "model": "llama-3.3-70b-versatile",
            "default_voice": "en-US-EmmaMultilingualNeural",
            "groq_configured": True,
        }

        voices = client.get("/api/voices")
        assert voices.status_code == 200
        payload = voices.json()
        assert payload["default_voice"] == "en-US-EmmaMultilingualNeural"
        assert "en-US-EmmaMultilingualNeural" in [v["id"] for v in payload["voices"]]
        assert "orpheus:autumn" in [v["id"] for v in payload["voices"]]


def test_chat_default_voice_and_cors() -> None:
    llm_stub = StubLLMService("Well, that sounds fun! How long have you been practicing?")
    tts_stub = StubTTSService(b"ID3-mock-mp3-audio")
    client, _, _ = make_test_client(llm_stub, tts_stub)

    with client:
        response = client.post(
            "/api/chat",
            headers={"Origin": "http://localhost:5173"},
            json={
                "message": "Yesterday I go to park with friend.",
                "history": [
                    {"role": "user", "content": "Hi there!"},
                    {"role": "assistant", "content": "Hey! How's your day going?"},
                ],
            },
        )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "*"

    body = response.json()
    assert body["reply_text"] == "Well, that sounds fun! How long have you been practicing?"
    assert base64.b64decode(body["audio_base64"]) == b"ID3-mock-mp3-audio"

    assert len(llm_stub.calls) == 1
    assert llm_stub.calls[0][0] == "Yesterday I go to park with friend."
    assert len(llm_stub.calls[0][1]) == 2
    assert llm_stub.calls[0][2] == "english"

    assert tts_stub.calls == [
        ("Well, that sounds fun! How long have you been practicing?", "en-US-EmmaMultilingualNeural")
    ]


def test_chat_custom_voice_and_null_voice_fallback() -> None:
    client, _, tts_stub = make_test_client()
    with client:
        res_andrew = client.post(
            "/api/chat",
            json={"message": "Let's talk about movies.", "history": [], "voice": "en-US-AndrewNeural"},
        )
        assert res_andrew.status_code == 200

        res_neerja = client.post(
            "/api/chat",
            json={"message": "I love spicy food.", "history": [], "voice": "en-IN-NeerjaNeural"},
        )
        assert res_neerja.status_code == 200

        res_prabhat = client.post(
            "/api/chat",
            json={"message": "Let's practice tech talk.", "history": [], "voice": "en-IN-PrabhatNeural"},
        )
        assert res_prabhat.status_code == 200

        res_null = client.post(
            "/api/chat",
            json={"message": "What's up?", "history": [], "voice": None},
        )
        assert res_null.status_code == 200

    assert [voice for _, voice in tts_stub.calls] == [
        "en-US-AndrewNeural",
        "en-IN-NeerjaNeural",
        "en-IN-PrabhatNeural",
        "en-US-EmmaMultilingualNeural",
    ]


def test_chat_hinglish_modes_and_voice_routing() -> None:
    llm_stub = StubLLMService("Arre haan yaar, Monday toh hectic hota hi hai!")
    tts_stub = StubTTSService()
    client, _, _ = make_test_client(llm_stub, tts_stub)

    with client:
        res_bridge = client.post(
            "/api/chat",
            json={
                "message": "Aaj office mein bahut kaam tha",
                "history": [],
                "voice": "en-IN-NeerjaExpressiveNeural",
                "mode": "hinglish_to_english",
            },
        )
        assert res_bridge.status_code == 200

        res_hinglish_female = client.post(
            "/api/chat",
            json={
                "message": "Kal main movie dekhne gaya tha",
                "history": [],
                "voice": "en-US-EmmaMultilingualNeural",
                "mode": "hinglish",
            },
        )
        assert res_hinglish_female.status_code == 200

        res_hinglish_male = client.post(
            "/api/chat",
            json={
                "message": "Haan bhai sab badhiya",
                "history": [],
                "voice": "en-US-BrianMultilingualNeural",
                "mode": "hinglish",
            },
        )
        assert res_hinglish_male.status_code == 200

    assert [call[2] for call in llm_stub.calls] == [
        "hinglish_to_english",
        "hinglish",
        "hinglish",
    ]
    assert [voice for _, voice in tts_stub.calls] == [
        "en-IN-NeerjaExpressiveNeural",
        "hi-IN-SwaraNeural",
        "hi-IN-MadhurNeural",
    ]


def test_chat_validation_errors() -> None:
    client, _, _ = make_test_client()
    with client:
        empty_msg = client.post("/api/chat", json={"message": "   ", "history": []})
        assert empty_msg.status_code == 422

        bad_voice = client.post(
            "/api/chat",
            json={"message": "Hello!", "history": [], "voice": "en-US-UnknownVoice"},
        )
        assert bad_voice.status_code == 422


def test_root_serves_frontend_when_dist_exists() -> None:
    from app.main import FRONTEND_DIST_DIR

    client, _, _ = make_test_client()
    with client:
        res = client.get("/")
        if FRONTEND_DIST_DIR.is_dir():
            assert res.status_code == 200
            assert "text/html" in res.headers.get("content-type", "")


def test_groq_service_build_messages_and_missing_key() -> None:
    service = GroqConversationService(api_key="", max_history_messages=2)
    history = [
        ChatMessage(role="user", content="msg 1"),
        ChatMessage(role="assistant", content="msg 2"),
        ChatMessage(role="user", content="msg 3"),
    ]
    built = service.build_messages("latest", history)
    assert built == [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "assistant", "content": "msg 2"},
        {"role": "user", "content": "msg 3"},
        {"role": "user", "content": "latest"},
    ]

    try:
        asyncio.run(service.generate_reply("hello", []))
        raise AssertionError("Expected LLMServiceError when API key is missing")
    except LLMServiceError as exc:
        assert exc.status_code == 503


def test_groq_service_calls_llama_model() -> None:
    service = GroqConversationService(api_key="test-key", model="llama-3.3-70b-versatile")
    mock_completion = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="  Sounds great! Wanna try again?  "))]
    )
    mock_create = AsyncMock(return_value=mock_completion)
    service._client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=mock_create)),
        close=AsyncMock(),
    )

    reply = asyncio.run(service.generate_reply("Hello friend", []))
    assert reply == "Sounds great! Wanna try again?"
    mock_create.assert_awaited_once()
    kwargs = mock_create.call_args.kwargs
    assert kwargs["model"] == "llama-3.3-70b-versatile"
    assert kwargs["messages"][0]["role"] == "system"
    assert kwargs["messages"][-1] == {"role": "user", "content": "Hello friend"}


def test_edge_tts_service_streams_and_encodes_base64() -> None:
    async def fake_stream():
        yield {"type": "WordBoundary", "data": b"ignored"}
        yield {"type": "audio", "data": b"chunk1-"}
        yield {"type": "audio", "data": b"chunk2"}

    fake_communicate = MagicMock()
    fake_communicate.stream = fake_stream

    with patch("app.services.tts.edge_tts.Communicate", return_value=fake_communicate) as mock_comm:
        service = EdgeTTSService(timeout_seconds=5.0)
        encoded = asyncio.run(service.synthesize_mp3_base64("Hey there!", voice="en-US-AvaNeural"))

    mock_comm.assert_called_once_with(text="Hey there!", voice="en-US-AvaNeural")
    assert base64.b64decode(encoded) == b"chunk1-chunk2"


def test_edge_tts_service_raises_on_empty_audio() -> None:
    async def empty_stream():
        if False:
            yield {}

    fake_communicate = MagicMock()
    fake_communicate.stream = empty_stream

    with patch("app.services.tts.edge_tts.Communicate", return_value=fake_communicate):
        service = EdgeTTSService(timeout_seconds=5.0)
        try:
            asyncio.run(service.synthesize_mp3_base64("Hello"))
            raise AssertionError("Expected TTSServiceError when stream yields no audio")
        except TTSServiceError as exc:
            assert exc.status_code == 502
