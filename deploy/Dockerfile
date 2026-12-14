# liplab-next 데모: API + 앱 화면 + (있으면) 발음 채점기를 한 이미지에. 빌드 문맥은 deploy/_stage/ (stage.sh).
#   cd deploy/_stage && flyctl deploy --config fly.next.toml --app liplab-next   (또는 --dockerfile Dockerfile)
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1

# API 가상환경 (가볍게)
WORKDIR /app
COPY apps/api/requirements.txt /tmp/api-req.txt
# pytest 는 운영에 필요 없다
RUN grep -viE '^(pytest|python-dotenv)' /tmp/api-req.txt > /tmp/api-req-run.txt \
 && python -m venv /opt/api \
 && /opt/api/bin/pip install -r /tmp/api-req-run.txt \
 && /opt/api/bin/pip install "python-dotenv>=1.0"

# 채점기 가상환경 (torch CPU 휠). 채점기를 뺀 스테이징이면 이 단계는 .absent 만 보고 건너뛴다.
COPY apps/scorer/ /app/apps/scorer/
RUN if [ -f /app/apps/scorer/requirements.txt ]; then \
      python -m venv /opt/scorer \
      && /opt/scorer/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch==2.14.0 \
      && grep -viE '^(torch|pytest)' /app/apps/scorer/requirements.txt > /tmp/sc-req.txt \
      && /opt/scorer/bin/pip install -r /tmp/sc-req.txt ; \
    fi

# 앱 코드·콘텐츠·화면·개발용 파일
COPY apps/api/ /app/apps/api/
COPY packages/content/ /app/packages/content/
COPY models/ /app/models/
COPY web/ /app/web/
COPY brand/ /app/brand/
COPY dev/ /app/dev/
COPY app-assets/ /app/app-assets/
COPY serve.py start.sh healthwait.py /app/
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh \
 && useradd --system --uid 10001 --home /nonexistent liplab \
 && mkdir -p /data /app/apps/scorer/var \
 && chown -R liplab:liplab /data /app/apps/scorer/var

# fly 볼륨은 root 소유로 붙는다: start.sh 가 root 로 DB 폴더 권한을 잡은 뒤 setpriv 로 liplab 으로 내려간다
ENV LIPLAB_DGOP_DIR=/app/models \
    LIPLAB_WEB_DIR=/app/web LIPLAB_BRAND_DIR=/app/brand LIPLAB_DEV_DIR=/app/dev LIPLAB_APP_ASSETS_DIR=/app/app-assets \
    PYTHONPATH=/app/apps/api/src
EXPOSE 8080
CMD ["/app/start.sh"]
