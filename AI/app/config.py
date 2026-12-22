import re
from pathlib import Path

from pydantic_settings import BaseSettings

# Base directory for the AI application
BASE_DIR = Path(__file__).resolve().parent.parent

_PLACEHOLDER = re.compile(r"^(your_|changeme|replace|long-random-string)", re.IGNORECASE)


def _is_unset(value: str) -> bool:
    text = "" if value is None else str(value).strip()
    return not text or bool(_PLACEHOLDER.match(text))


class Settings(BaseSettings):
    # Secrets have no defaults: see the validation below.
    google_api_key: str = ""
    internal_api_key: str = ""

    chat_model: str = "gemini-3.6-flash"
    fallback_models: str = "gemini-3.6-flash,gemini-3.5-flash,gemini-3.8-flash"
    embedding_model: str = "models/gemini-embedding-001"
    index_dir: str = str(BASE_DIR / "data" / "faiss_index")
    raw_data_dir: str = str(BASE_DIR / "data" / "raw")
    urls_file: str = str(BASE_DIR / "data" / "urls.txt")
    top_k: int = 4
    score_threshold: float = 1.3  # FAISS L2 distance threshold

    class Config:
        env_file = str(BASE_DIR / ".env")
        extra = "ignore"


settings = Settings()


def _resolve_ai_path(value: str) -> str:
    """Resolve configured paths relative to AI/, independent of launch directory."""
    path = Path(value).expanduser()
    if not path.is_absolute():
        path = BASE_DIR / path
    return str(path.resolve())


settings.index_dir = _resolve_ai_path(settings.index_dir)
settings.raw_data_dir = _resolve_ai_path(settings.raw_data_dir)
settings.urls_file = _resolve_ai_path(settings.urls_file)

# Fail fast with variable names only; never log or include secret values.
_required = {
    "GOOGLE_API_KEY": settings.google_api_key,
    "INTERNAL_API_KEY": settings.internal_api_key,
}
_missing = [name for name, value in _required.items() if _is_unset(value)]
if _missing:
    raise RuntimeError(
        "Missing or placeholder AI service environment variable(s): "
        + ", ".join(_missing)
        + ". Copy AI/.env.example to AI/.env and set real values."
    )
