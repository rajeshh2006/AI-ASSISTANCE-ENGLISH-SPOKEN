"""Groq LLM service for generating natural spoken English replies."""

from __future__ import annotations

import logging
from typing import Dict, List, Sequence

import groq
from groq import AsyncGroq

from app.prompts import get_system_prompt
from app.schemas import ChatMessage

logger = logging.getLogger(__name__)


FALLBACK_CHAT_MODELS = (
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-20b",
    "openai/gpt-oss-120b",
)


class LLMServiceError(Exception):
    """Domain error raised when Groq chat completion fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class GroqConversationService:
    """Async client wrapper around Groq chat completions."""

    def __init__(
        self,
        api_key: str,
        model: str = "llama-3.3-70b-versatile",
        max_history_messages: int = 20,
        timeout_seconds: float = 20.0,
    ) -> None:
        self._api_key = api_key
        self._model = model
        self._max_history_messages = max_history_messages
        self._timeout_seconds = timeout_seconds
        self._client = (
            AsyncGroq(
                api_key=api_key,
                timeout=timeout_seconds,
                max_retries=2,
            )
            if api_key
            else None
        )

    @property
    def is_configured(self) -> bool:
        """Return True when a Groq API key is available."""
        return self._client is not None

    @property
    def model(self) -> str:
        """Return the configured Groq model identifier."""
        return self._model

    def build_messages(
        self,
        user_message: str,
        history: Sequence[ChatMessage],
        mode: str = "english",
    ) -> List[Dict[str, str]]:
        """Build the system + bounded history + current user message list."""
        messages: List[Dict[str, str]] = [
            {"role": "system", "content": get_system_prompt(mode)}
        ]
        if self._max_history_messages > 0 and history:
            recent_history = history[-self._max_history_messages :]
            for item in recent_history:
                messages.append({"role": item.role, "content": item.content})
        messages.append({"role": "user", "content": user_message})
        return messages

    async def generate_reply(
        self,
        user_message: str,
        history: Sequence[ChatMessage],
        mode: str = "english",
    ) -> str:
        """Generate a short, natural conversational reply from Groq."""
        if self._client is None:
            raise LLMServiceError(
                "GROQ_API_KEY is not configured on the server.",
                status_code=503,
            )

        messages = self.build_messages(
            user_message=user_message,
            history=history,
            mode=mode,
        )

        candidate_models = [self._model] + [
            m for m in FALLBACK_CHAT_MODELS if m != self._model
        ]
        completion = None
        last_not_found_exc = None

        for idx, model_name in enumerate(candidate_models):
            try:
                completion = await self._client.chat.completions.create(
                    model=model_name,
                    messages=messages,
                    temperature=0.75,
                    max_tokens=200,
                    top_p=0.9,
                )
                if idx > 0:
                    logger.warning(
                        "Configured model %s unavailable; switched to fallback model %s.",
                        self._model,
                        model_name,
                    )
                    self._model = model_name
                break
            except groq.AuthenticationError as exc:
                logger.error("Groq authentication failed: %s", exc)
                raise LLMServiceError(
                    "LLM authentication failed. Verify GROQ_API_KEY.",
                    status_code=502,
                ) from exc
            except groq.RateLimitError as exc:
                logger.warning("Groq rate limit reached: %s", exc)
                raise LLMServiceError(
                    "Conversation service is temporarily rate-limited. Please try again shortly.",
                    status_code=429,
                ) from exc
            except groq.APITimeoutError as exc:
                logger.warning("Groq request timed out after %ss: %s", self._timeout_seconds, exc)
                raise LLMServiceError(
                    "Conversation model timed out. Please try again.",
                    status_code=504,
                ) from exc
            except groq.APIConnectionError as exc:
                logger.error("Failed to connect to Groq API: %s", exc)
                raise LLMServiceError(
                    "Unable to reach conversation model provider.",
                    status_code=502,
                ) from exc
            except groq.APIStatusError as exc:
                if exc.status_code == 404:
                    logger.warning("Groq model %s unavailable (404); trying fallback.", model_name)
                    last_not_found_exc = exc
                    continue
                logger.error("Groq API error (status=%s): %s", exc.status_code, exc)
                raise LLMServiceError(
                    f"Conversation model returned an upstream error (status {exc.status_code}).",
                    status_code=502,
                ) from exc

        if completion is None:
            raise LLMServiceError(
                "Configured Groq model is unavailable for your API key. Check GROQ_MODEL in .env.",
                status_code=502,
            ) from last_not_found_exc

        if not completion.choices:
            raise LLMServiceError("Conversation model returned no choices.", status_code=502)

        reply = (completion.choices[0].message.content or "").strip()
        if not reply:
            raise LLMServiceError("Conversation model returned an empty reply.", status_code=502)

        return reply

    async def close(self) -> None:
        """Close the underlying async HTTP client."""
        if self._client is not None:
            await self._client.close()
