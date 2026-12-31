FROM python:3.13-slim
RUN pip install --no-cache-dir confluent-kafka==2.12.2
WORKDIR /app
COPY mock_cp.py .
USER 65534:65534
ENTRYPOINT ["python", "-u", "mock_cp.py"]
