FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd -m club && mkdir -p media staticfiles && chown -R club:club media staticfiles
USER club
CMD ["gunicorn","config.wsgi","-b","0.0.0.0:8000","--workers","2","--threads","12","--timeout","75"]
