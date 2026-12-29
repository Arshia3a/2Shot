FROM node:24-bookworm-slim AS ui
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY ui ./ui
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=10000
WORKDIR /app
# ffprobe reads actual frame presentation timing from bounded local previews.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home studio
COPY --chown=studio:studio backend ./backend
COPY --chown=studio:studio ui/index.html ./ui/index.html
COPY --chown=studio:studio Vazirmatn.ttf director.png ./
COPY --from=ui --chown=studio:studio /app/dist ./dist
USER studio
EXPOSE 10000
CMD ["sh", "-c", "exec uvicorn backend.main:app --host 0.0.0.0 --port \"$PORT\" --no-proxy-headers"]
