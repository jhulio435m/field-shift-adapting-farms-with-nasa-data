# Stage 1: Build Vite + React + TypeScript frontend
FROM node:22-alpine AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY data/agronomy/ /app/data/agronomy/
COPY frontend/ ./
COPY backend/app/data/locales/ /app/backend/app/data/locales/
ARG VITE_KUSI_WHATSAPP_NUMBER=""
ARG VITE_KUSI_TELEGRAM_BOT=""
ARG VITE_PRIVACY_CONTACT=""
ARG VITE_CONTACT_EMAIL=""
ENV VITE_KUSI_WHATSAPP_NUMBER=$VITE_KUSI_WHATSAPP_NUMBER \
    VITE_KUSI_TELEGRAM_BOT=$VITE_KUSI_TELEGRAM_BOT \
    VITE_PRIVACY_CONTACT=$VITE_PRIVACY_CONTACT \
    VITE_CONTACT_EMAIL=$VITE_CONTACT_EMAIL
RUN npm run build

# Stage 2: Python + FastAPI runtime
FROM python:3.12-slim AS runtime

COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy

WORKDIR /app/backend

COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY backend/app ./app
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

# Unprivileged runtime user; a fresh named volume inherits /app/data ownership.
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin app \
    && mkdir -p /app/data && chown app:app /app/data
USER app

EXPOSE 8000

# Proxy headers are on by default; FORWARDED_ALLOW_IPS (compose) says which proxies to trust.
CMD ["/app/backend/.venv/bin/uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
