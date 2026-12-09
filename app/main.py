"""FastAPI application entrypoint for the real-time English conversation partner."""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import DEFAULT_VOICE, Settings, get_settings
from app.schemas import (
    ChatRequest,
    ChatResponse,
    HealthResponse,
    VoiceInfo,
    VoicesResponse,
)
from app.services.llm import GroqConversationService, LLMServiceError
from app.services.tts import EdgeTTSService, TTSServiceError

AVAILABLE_VOICES = [
    VoiceInfo(
        id="en-US-EmmaMultilingualNeural",
        locale="en-US",
        gender="Female",
        description="Warm, natural expressive American English female voice (default).",
    ),
    VoiceInfo(
        id="en-US-AvaMultilingualNeural",
        locale="en-US",
        gender="Female",
        description="Friendly, conversational American English female voice.",
    ),
    VoiceInfo(
        id="en-US-BrianMultilingualNeural",
        locale="en-US",
        gender="Male",
        description="Warm, natural conversational American English male voice.",
    ),
    VoiceInfo(
        id="en-IN-NeerjaExpressiveNeural",
        locale="en-IN",
        gender="Female",
        description="Expressive, warm Indian English female voice.",
    ),
    VoiceInfo(
        id="hi-IN-SwaraNeural",
        locale="en-IN",
        gender="Female",
        description="Natural, conversational Indian female voice (great for English & Hinglish).",
    ),
    VoiceInfo(
        id="hi-IN-MadhurNeural",
        locale="en-IN",
        gender="Male",
        description="Natural, conversational Indian male voice (great for English & Hinglish).",
    ),
    VoiceInfo(
        id="en-IN-PrabhatNeural",
        locale="en-IN",
        gender="Male",
        description="Clear, friendly Indian English male voice.",
    ),
    VoiceInfo(
        id="orpheus:autumn",
        locale="en-US",
        gender="Female",
        description="Groq Orpheus studio-human female voice (requires Groq terms acceptance).",
    ),
    VoiceInfo(
        id="orpheus:hannah",
        locale="en-US",
        gender="Female",
        description="Groq Orpheus casual female voice (requires Groq terms acceptance).",
    ),
    VoiceInfo(
        id="orpheus:austin",
        locale="en-US",
        gender="Male",
        description="Groq Orpheus warm male voice (requires Groq terms acceptance).",
    ),
    VoiceInfo(
        id="orpheus:daniel",
        locale="en-US",
        gender="Male",
        description="Groq Orpheus conversational male voice (requires Groq terms acceptance).",
    ),
]


MALE_VOICE_IDS = {
    "en-US-BrianMultilingualNeural",
    "en-US-AndrewNeural",
    "en-IN-PrabhatNeural",
    "hi-IN-MadhurNeural",
    "orpheus:austin",
    "orpheus:daniel",
}


def resolve_tts_voice(selected_voice: str, mode: str) -> str:
    """Use a Hindi+English capable voice when replying in casual Hinglish."""
    if mode == "hinglish" and not selected_voice.startswith("hi-IN-"):
        return "hi-IN-MadhurNeural" if selected_voice in MALE_VOICE_IDS else "hi-IN-SwaraNeural"
    return selected_voice


def configure_logging(level: str) -> None:
    """Configure application logging format and level."""
    logging.basicConfig(
        level=getattr(logging, level, logging.INFO),
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Initialize and cleanly tear down shared service clients."""
    settings = get_settings()
    configure_logging(settings.log_level)
    logger = logging.getLogger(__name__)

    llm_service = GroqConversationService(
        api_key=settings.groq_api_key,
        model=settings.groq_model,
        max_history_messages=settings.max_history_messages,
        timeout_seconds=settings.llm_timeout_seconds,
    )
    tts_service = EdgeTTSService(
        timeout_seconds=settings.tts_timeout_seconds,
        groq_api_key=settings.groq_api_key,
    )

    app.state.settings = settings
    app.state.llm_service = llm_service
    app.state.tts_service = tts_service

    if not llm_service.is_configured:
        logger.warning("GROQ_API_KEY is not set. /chat requests will return 503 until configured.")
    else:
        logger.info("English conversation backend started (model=%s).", settings.groq_model)

    try:
        yield
    finally:
        await llm_service.close()
        await tts_service.close()


def get_app_settings(request: Request) -> Settings:
    """Retrieve cached settings from app state or environment."""
    return getattr(request.app.state, "settings", None) or get_settings()


def get_llm_service(request: Request) -> GroqConversationService:
    """Retrieve the shared GroqConversationService instance."""
    service = getattr(request.app.state, "llm_service", None)
    if service is None:
        settings = get_app_settings(request)
        service = GroqConversationService(
            api_key=settings.groq_api_key,
            model=settings.groq_model,
            max_history_messages=settings.max_history_messages,
            timeout_seconds=settings.llm_timeout_seconds,
        )
        request.app.state.llm_service = service
    return service


def get_tts_service(request: Request) -> EdgeTTSService:
    """Retrieve the shared EdgeTTSService instance."""
    service = getattr(request.app.state, "tts_service", None)
    if service is None:
        settings = get_app_settings(request)
        service = EdgeTTSService(
            timeout_seconds=settings.tts_timeout_seconds,
            groq_api_key=settings.groq_api_key,
        )
        request.app.state.tts_service = service
    return service


BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"


class SPAStaticFiles(StaticFiles):
    """Serve compiled Vite static assets with index.html fallback for SPA routes."""

    async def get_response(self, path: str, scope):  # type: ignore[override]
        try:
            response = await super().get_response(path, scope)
            if response.status_code == 404 and not path.startswith("api/"):
                index_file = FRONTEND_DIST_DIR / "index.html"
                if index_file.is_file():
                    return FileResponse(index_file)
            return response
        except StarletteHTTPException as exc:
            if exc.status_code == 404 and not path.startswith("api/"):
                index_file = FRONTEND_DIST_DIR / "index.html"
                if index_file.is_file():
                    return FileResponse(index_file)
            raise


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title="English Conversation Partner API",
        description="Real-time spoken English practice backend powered by Groq Llama 3.3 70B and Edge TTS.",
        version="1.0.0",
        lifespan=lifespan,
    )

    # Allow any frontend origin to connect directly without CORS issues.
    application.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(LLMServiceError)
    async def handle_llm_error(_: Request, exc: LLMServiceError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    @application.exception_handler(TTSServiceError)
    async def handle_tts_error(_: Request, exc: TTSServiceError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    @application.get("/api/health", response_model=HealthResponse, tags=["System"])
    async def health_check(
        settings: Settings = Depends(get_app_settings),
        llm_service: GroqConversationService = Depends(get_llm_service),
    ) -> HealthResponse:
        """Liveness and configuration readiness endpoint."""
        default_voice = settings.default_voice if settings.default_voice else DEFAULT_VOICE
        return HealthResponse(
            status="ok",
            model=llm_service.model,
            default_voice=default_voice,  # type: ignore[arg-type]
            groq_configured=llm_service.is_configured,
        )

    @application.get("/api/voices", response_model=VoicesResponse, tags=["Speech"])
    async def list_voices(
        settings: Settings = Depends(get_app_settings),
    ) -> VoicesResponse:
        """List supported neural voices for Edge TTS synthesis."""
        default_voice = settings.default_voice if settings.default_voice else DEFAULT_VOICE
        return VoicesResponse(
            default_voice=default_voice,  # type: ignore[arg-type]
            voices=AVAILABLE_VOICES,
        )

    @application.post("/api/chat", response_model=ChatResponse, tags=["Conversation"])
    async def chat(
        payload: ChatRequest,
        llm_service: GroqConversationService = Depends(get_llm_service),
        tts_service: EdgeTTSService = Depends(get_tts_service),
    ) -> ChatResponse:
        """Generate a conversational AI reply and synthesize it to base64 MP3 audio."""
        logger = logging.getLogger(__name__)
        started = time.perf_counter()

        selected_voice = payload.voice or DEFAULT_VOICE
        selected_mode = payload.mode or "english"
        tts_voice = resolve_tts_voice(selected_voice, selected_mode)

        reply_text = await llm_service.generate_reply(
            user_message=payload.message,
            history=payload.history,
            mode=selected_mode,
        )
        llm_elapsed = time.perf_counter() - started

        tts_started = time.perf_counter()
        if hasattr(tts_service, "synthesize_audio_base64"):
            audio_base64, audio_mime_type = await tts_service.synthesize_audio_base64(
                text=reply_text,
                voice=tts_voice,
            )
        else:
            audio_base64 = await tts_service.synthesize_mp3_base64(
                text=reply_text,
                voice=tts_voice,
            )
            audio_mime_type = "audio/mp3"
        tts_elapsed = time.perf_counter() - tts_started

        logger.info(
            "POST /api/chat completed | mode=%s | voice=%s | llm=%.2fs | tts=%.2fs | reply_chars=%d",
            selected_mode,
            tts_voice,
            llm_elapsed,
            tts_elapsed,
            len(reply_text),
        )

        return ChatResponse(
            reply_text=reply_text,
            audio_base64=audio_base64,
            audio_mime_type=audio_mime_type,
        )

    if FRONTEND_DIST_DIR.is_dir():
        application.mount(
            "/",
            SPAStaticFiles(directory=str(FRONTEND_DIST_DIR), html=True),
            name="frontend",
        )

    return application


app = create_app()
