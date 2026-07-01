"""Central configuration, loaded from environment / .env via pydantic-settings.

Every tunable lives here so the service stays 12-factor and horizontally scalable:
nothing reads os.environ directly, and every dependency (db, redis, providers, llm)
is configured from a single typed object.
"""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ---- App ----------------------------------------------------------------
    app_name: str = "Atlas Jobs API"
    environment: str = "development"
    api_prefix: str = "/api/v1"
    # Dev convenience: create tables on startup. In prod use Alembic and set False.
    auto_create_tables: bool = True
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
    ]

    # ---- Database (Postgres) ------------------------------------------------
    # Overridden by docker-compose to point at the `db` service.
    database_url: str = "postgresql+asyncpg://atlas:atlas@localhost:5432/atlas"
    db_pool_size: int = 20
    db_max_overflow: int = 10
    db_echo: bool = False

    # ---- Redis / task queue -------------------------------------------------
    redis_url: str = "redis://localhost:6379/0"

    # ---- LLM ----------------------------------------------------------------
    # OpenAI / GPT — used for tailoring (the résumé writer).
    openai_api_key: str | None = None
    default_gpt_model: str = "gpt-5.5"
    model_list_size: int = 5          # UI picker shows the latest N gpt-* models
    llm_temperature: float = 0.2
    llm_max_concurrency: int = 6      # parallel extraction/scoring calls per search

    # DeepSeek — used for job search parsing, extraction, and fit-scoring
    # (high-volume, cheaper). OpenAI-compatible API via langchain-openai.
    deepseek_api_key: str | None = None
    deepseek_base_url: str = "https://api.deepseek.com"
    deepseek_model: str = "deepseek-v4-flash"

    # ---- External job providers --------------------------------------------
    serper_api_key: str | None = None
    scraping_bee_api_key: str | None = None
    brightdata_api_key: str | None = None

    # Apify actor (LinkedIn jobs). Token env: APIFY_API_KEY / apify_api_key.
    apify_api_key: str | None = None
    apify_actor_id: str = "JkfTWxtpgfvcRQn3p"
    apify_job_post_time: int = 24          # hours: only jobs posted within the last N
    apify_default_location: str = "Worldwide"

    # Which providers to run for a search (order = priority). Extend freely.
    enabled_providers: list[str] = ["apify"]
    max_results_per_search: int = 10

    # ---- Object storage (used by later phases: PDF/artifacts) ---------------
    s3_data_bucket: str | None = None
    s3_data_prefix: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
