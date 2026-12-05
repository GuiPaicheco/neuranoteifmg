from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "backend/.env"), extra="ignore")

    database_url: str = ""
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_secret_key: str = ""
    storage_bucket: str = "neuranote-anexos"
    allowed_origins: list[str] = ["http://localhost:5173"]
    brevo_api_key: str = ""
    email_from: str = ""
    app_url: str = "http://localhost:5173"
    cron_secret: str = ""


settings = Settings()
