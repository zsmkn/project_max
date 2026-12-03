#!/usr/bin/env bash
# 因應 AWS Learner Lab 重開 EC2 後公用 IP 變更的一鍵 TLS 憑證更新腳本（plan_5gateways_aws.md §4.3）。
# 自動抓取 EC2 目前公用 IP，重新簽發含該 IP SAN 的自簽憑證給 5 個 Gateway，並重啟 compose-gateways.yaml。
set -euo pipefail

PROJECT_HOME=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
CERT_DIR="${PROJECT_HOME}/gateway/certs"
COMPOSE_FILE="${PROJECT_HOME}/network/compose/compose-gateways.yaml"

mkdir -p "${CERT_DIR}"

# 支援 IMDSv2 與 IMDSv1，亦可透過 PUBLIC_IP 環境變數手動覆寫
if [ -z "${PUBLIC_IP:-}" ]; then
  TOKEN=$(curl -s -X PUT "http://169.254.169.254/latest/api/token" \
    -H "X-aws-ec2-metadata-token-ttl-seconds: 21600" \
    --connect-timeout 2 || true)
  if [ -n "${TOKEN}" ]; then
    PUBLIC_IP=$(curl -s -H "X-aws-ec2-metadata-token: ${TOKEN}" \
      http://169.254.169.254/latest/meta-data/public-ipv4 \
      --connect-timeout 2 || true)
  else
    PUBLIC_IP=$(curl -s http://169.254.169.254/latest/meta-data/public-ipv4 \
      --connect-timeout 2 || true)
  fi
fi

SAN="DNS:localhost,IP:127.0.0.1"
if [ -n "${PUBLIC_IP:-}" ]; then
  SAN="${SAN},IP:${PUBLIC_IP}"
  echo "==> 偵測到 EC2 公用 IP：${PUBLIC_IP}"
else
  echo "==> 未偵測到 EC2 公用 IP，僅簽發 localhost / 127.0.0.1 憑證"
fi

echo "==> 簽發自簽 TLS 憑證（SAN: ${SAN}）"
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout "${CERT_DIR}/gateway-key.pem" \
  -out "${CERT_DIR}/gateway-cert.pem" \
  -subj "/CN=${PUBLIC_IP:-localhost}" \
  -addext "subjectAltName=${SAN}"

# 容器內以非 root 的 node 使用者（UID 1000）唯讀掛載 /tls，需確保檔案可讀
chmod 644 "${CERT_DIR}/gateway-cert.pem" "${CERT_DIR}/gateway-key.pem"

if docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^gw-reg$'; then
  echo "==> 重新啟動 5 個獨立 Gateway 容器以套用新憑證"
  docker compose -f "${COMPOSE_FILE}" restart
fi

echo "==> 完成！前端展示網址：https://${PUBLIC_IP:-localhost}:8441/owner.html"
