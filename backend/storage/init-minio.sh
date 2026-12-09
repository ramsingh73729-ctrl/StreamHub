#!/bin/sh
set -eu
ENDPOINT=http://minio:9000
BUCKET=streamhub-quarantine
tries=0
until aws --endpoint-url "$ENDPOINT" s3api list-buckets >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 30 ]; then
    echo "MinIO did not become available in 60 seconds." >&2
    exit 1
  fi
  sleep 2
done
aws --endpoint-url "$ENDPOINT" s3api head-bucket --bucket "$BUCKET" >/dev/null 2>&1 || \
  aws --endpoint-url "$ENDPOINT" s3api create-bucket --bucket "$BUCKET" >/dev/null
aws --endpoint-url "$ENDPOINT" s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration file:///config/cors.json
aws --endpoint-url "$ENDPOINT" s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration file:///config/lifecycle.json
aws --endpoint-url "$ENDPOINT" s3api get-bucket-acl --bucket "$BUCKET" >/dev/null
echo "Private quarantine bucket configured. No public-read policy was created."
