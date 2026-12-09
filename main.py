"""Root ASGI entrypoint for running with `uvicorn main:app` or `python main.py`."""

import uvicorn

from app.config import get_settings
from app.main import app

__all__ = ["app"]

if __name__ == "__main__":
    settings = get_settings()
    uvicorn.run(
        "app.main:app",
        host=settings.host,
        port=settings.port,
        reload=False,
    )
