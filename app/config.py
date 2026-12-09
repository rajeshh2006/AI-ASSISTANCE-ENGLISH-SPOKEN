"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

from dotenv import load_dotenv

load_dotenv()

SUPPORTED_VOICES = (
    "en-US-EmmaMultilingualNeural",
    "en-US-AvaMultilingualNeural",
    "en-US-AvaNeural",
    "en-US-BrianMultilingualNeural",
    "en-US-AndrewNeural",
    "en-IN-NeerjaExpressiveNeural",
    "hi-IN-SwaraNeural",
    "hi-IN-MadhurNeural",
    "en-IN-NeerjaNeural",
    "en-IN-PrabhatNeural",
    "orpheus:autumn",
    "orpheus:hannah",
    "orpheus:austin",
    "orpheus:daniel",
)
DEFAULT_VOICE = "en-US-EmmaMultilingualNeural"
DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile"


def _get_int_env(name: str, default: int, minimum: int = 1) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"Environment variable {name} must be an integer, got {raw!r}.") from exc
    return max(value, minimum)


def _get_float_env(name: str, default: float, minimum: float = 0.0) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ValueError(f"Environment variable {name} must be a number, got {raw!r}.") from exc
    return max(value, minimum)


@dataclass(frozen=True)
class Settings:
    """Immutable runtime settings for the conversation backend."""

    groq_api_key: str
    groq_model: str
    default_voice: str
    max_history_messages: int
    llm_timeout_seconds: float
    tts_timeout_seconds: float
    log_level: str
    host: str
    port: int


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load and cache settings from environment variables."""
    default_voice = os.getenv("DEFAULT_VOICE", DEFAULT_VOICE).strip() or DEFAULT_VOICE
    if default_voice not in SUPPORTED_VOICES:
        default_voice = DEFAULT_VOICE

    return Settings(
        groq_api_key=os.getenv("GROQ_API_KEY", "").strip(),
        groq_model=os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL).strip() or DEFAULT_GROQ_MODEL,
        default_voice=default_voice,
        max_history_messages=_get_int_env("MAX_HISTORY_MESSAGES", 20, minimum=0),
        llm_timeout_seconds=_get_float_env("LLM_TIMEOUT_SECONDS", 20.0, minimum=1.0),
        tts_timeout_seconds=_get_float_env("TTS_TIMEOUT_SECONDS", 20.0, minimum=1.0),
        log_level=os.getenv("LOG_LEVEL", "INFO").strip().upper() or "INFO",
        host=os.getenv("HOST", "0.0.0.0").strip() or "0.0.0.0",
        port=_get_int_env("PORT", 8000, minimum=1),
    )
