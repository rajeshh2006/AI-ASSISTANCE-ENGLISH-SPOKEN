"""Speech synthesis service supporting Edge TTS expressive voices and Groq Orpheus."""

from __future__ import annotations

import asyncio
import base64
import logging
from typing import Optional, Tuple

import aiohttp
import edge_tts
from groq import AsyncGroq

from app.config import DEFAULT_VOICE

logger = logging.getLogger(__name__)

ORPHEUS_MODEL = "canopylabs/orpheus-v1-english"
ORPHEUS_FALLBACK_MAP = {
    "autumn": "en-US-EmmaMultilingualNeural",
    "hannah": "en-US-AvaMultilingualNeural",
    "diana": "en-US-EmmaMultilingualNeural",
    "austin": "en-US-BrianMultilingualNeural",
    "daniel": "en-US-BrianMultilingualNeural",
    "troy": "en-US-BrianMultilingualNeural",
}
VOICE_PROSODY = {
    "en-IN-NeerjaExpressiveNeural": ("+12%", "+2Hz"),
    "en-IN-NeerjaNeural": ("+12%", "+0Hz"),
    "hi-IN-SwaraNeural": ("+11%", "+0Hz"),
    "hi-IN-MadhurNeural": ("+8%", "+0Hz"),
    "en-IN-PrabhatNeural": ("+5%", "+0Hz"),
    "en-US-EmmaMultilingualNeural": ("+4%", "+0Hz"),
    "en-US-AvaMultilingualNeural": ("+4%", "+0Hz"),
    "en-US-BrianMultilingualNeural": ("+4%", "+0Hz"),
}


class TTSServiceError(Exception):
    """Domain error raised when speech synthesis fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class EdgeTTSService:
    """Async text-to-speech service backed by Edge TTS and optional Groq Orpheus."""

    def __init__(
        self,
        timeout_seconds: float = 20.0,
        groq_api_key: str = "",
    ) -> None:
        self._timeout_seconds = timeout_seconds
        self._connector: Optional[aiohttp.TCPConnector] = None
        self._groq_client: Optional[AsyncGroq] = (
            AsyncGroq(api_key=groq_api_key, timeout=timeout_seconds, max_retries=1)
            if groq_api_key
            else None
        )

    def _get_connector(self) -> aiohttp.TCPConnector:
        """Lazily initialize a shared TCP/DNS connector for faster Edge TTS calls."""
        if self._connector is None or self._connector.closed:
            self._connector = aiohttp.TCPConnector(limit=16, ttl_dns_cache=300)
        return self._connector

    async def _collect_mp3_bytes(
        self,
        text: str,
        voice: str,
        rate: Optional[str] = None,
        pitch: Optional[str] = None,
    ) -> bytes:
        if rate is None and pitch is None:
            default_rate, default_pitch = VOICE_PROSODY.get(voice, ("+0%", "+0Hz"))
        else:
            default_rate = rate or "+0%"
            default_pitch = pitch or "+0Hz"

        communicate = edge_tts.Communicate(
            text=text,
            voice=voice,
            rate=default_rate,
            pitch=default_pitch,
            connector=self._get_connector(),
        )
        audio_buffer = bytearray()

        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                audio_buffer.extend(chunk["data"])

        return bytes(audio_buffer)

    async def _synthesize_orpheus_wav(self, text: str, orpheus_voice: str) -> bytes:
        if self._groq_client is None:
            raise RuntimeError("Groq API key is not configured for Orpheus TTS.")

        response = await self._groq_client.audio.speech.create(
            model=ORPHEUS_MODEL,
            voice=orpheus_voice,
            input=text,
            response_format="wav",
        )
        return await response.read()

    async def synthesize_mp3_base64(
        self,
        text: str,
        voice: str = DEFAULT_VOICE,
    ) -> str:
        """Convert text into MP3 audio via Edge TTS and return base64 ASCII string."""
        cleaned_text = text.strip()
        if not cleaned_text:
            raise TTSServiceError("Cannot synthesize empty text.", status_code=400)

        try:
            audio_bytes = await asyncio.wait_for(
                self._collect_mp3_bytes(text=cleaned_text, voice=voice),
                timeout=self._timeout_seconds,
            )
        except asyncio.TimeoutError as exc:
            logger.warning("Edge TTS timed out after %ss for voice=%s", self._timeout_seconds, voice)
            raise TTSServiceError(
                "Speech synthesis timed out. Please try again.",
                status_code=504,
            ) from exc
        except Exception as exc:
            if voice != "en-US-EmmaMultilingualNeural":
                logger.warning("Edge TTS failed for %s (%s); retrying with en-US-EmmaMultilingualNeural", voice, exc)
                try:
                    audio_bytes = await asyncio.wait_for(
                        self._collect_mp3_bytes(text=cleaned_text, voice="en-US-EmmaMultilingualNeural"),
                        timeout=self._timeout_seconds,
                    )
                    if audio_bytes:
                        return base64.b64encode(audio_bytes).decode("ascii")
                except Exception:
                    pass
            logger.exception("Edge TTS synthesis failed for voice=%s: %s", voice, exc)
            raise TTSServiceError(
                "Failed to synthesize speech audio.",
                status_code=502,
            ) from exc

        if not audio_bytes:
            logger.error("Edge TTS returned empty audio for voice=%s", voice)
            raise TTSServiceError(
                "Speech synthesis returned empty audio.",
                status_code=502,
            )

        return base64.b64encode(audio_bytes).decode("ascii")

    async def synthesize_audio_base64(
        self,
        text: str,
        voice: str = DEFAULT_VOICE,
    ) -> Tuple[str, str]:
        """Synthesize speech and return (base64_audio, mime_type)."""
        cleaned_text = text.strip()
        if not cleaned_text:
            raise TTSServiceError("Cannot synthesize empty text.", status_code=400)

        if voice.startswith("orpheus:"):
            orpheus_voice = voice.split(":", 1)[1].strip() or "autumn"
            try:
                wav_bytes = await asyncio.wait_for(
                    self._synthesize_orpheus_wav(text=cleaned_text, orpheus_voice=orpheus_voice),
                    timeout=self._timeout_seconds,
                )
                if wav_bytes:
                    return base64.b64encode(wav_bytes).decode("ascii"), "audio/wav"
            except Exception as exc:
                fallback_voice = ORPHEUS_FALLBACK_MAP.get(orpheus_voice, "en-US-EmmaMultilingualNeural")
                logger.warning(
                    "Groq Orpheus TTS unavailable (%s); falling back to %s",
                    exc,
                    fallback_voice,
                )
                mp3_b64 = await self.synthesize_mp3_base64(text=cleaned_text, voice=fallback_voice)
                return mp3_b64, "audio/mp3"

        mp3_b64 = await self.synthesize_mp3_base64(text=cleaned_text, voice=voice)
        return mp3_b64, "audio/mp3"

    async def close(self) -> None:
        """Close the underlying Groq client and Edge TTS connector if initialized."""
        if self._groq_client is not None:
            await self._groq_client.close()
        if self._connector is not None and not self._connector.closed:
            await self._connector.close()
