"""Pydantic request and response schemas for the API."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.config import DEFAULT_VOICE

VoiceOption = Literal[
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
]

ConversationMode = Literal[
    "english",
    "hinglish_to_english",
    "hinglish",
]


class ChatMessage(BaseModel):
    """Single turn in the conversation history."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)

    @field_validator("content")
    @classmethod
    def strip_non_empty_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message content cannot be blank.")
        return cleaned


class ChatRequest(BaseModel):
    """Payload accepted by POST /chat."""

    message: str = Field(..., min_length=1, max_length=4000, description="The user's spoken/transcribed message.")
    history: List[ChatMessage] = Field(
        default_factory=list,
        description="Previous conversation turns ordered from oldest to newest.",
    )
    voice: Optional[VoiceOption] = Field(
        default=DEFAULT_VOICE,
        description="Neural voice to use for audio synthesis.",
    )
    mode: Optional[ConversationMode] = Field(
        default="english",
        description="Conversation style: english, hinglish_to_english, or hinglish.",
    )

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("message cannot be empty or whitespace.")
        return cleaned

    @field_validator("voice", mode="before")
    @classmethod
    def normalize_voice(cls, value: Optional[str]) -> str:
        if value is None:
            return DEFAULT_VOICE
        if isinstance(value, str):
            stripped = value.strip()
            return stripped if stripped else DEFAULT_VOICE
        return value

    @field_validator("mode", mode="before")
    @classmethod
    def normalize_mode(cls, value: Optional[str]) -> str:
        if value is None:
            return "english"
        if isinstance(value, str):
            stripped = value.strip()
            return stripped if stripped else "english"
        return value


class ChatResponse(BaseModel):
    """Response returned by POST /chat."""

    reply_text: str = Field(..., description="Conversational reply from the AI friend.")
    audio_base64: str = Field(..., description="Base64-encoded audio of reply_text.")
    audio_mime_type: str = Field(
        default="audio/mp3",
        description="MIME type of the returned base64 audio (e.g. audio/mp3 or audio/wav).",
    )


class VoiceInfo(BaseModel):
    """Metadata describing a supported TTS voice."""

    id: VoiceOption
    locale: str
    gender: str
    description: str


class VoicesResponse(BaseModel):
    """Response returned by GET /voices."""

    default_voice: VoiceOption
    voices: List[VoiceInfo]


class HealthResponse(BaseModel):
    """Response returned by GET /health."""

    status: Literal["ok"]
    model: str
    default_voice: VoiceOption
    groq_configured: bool
