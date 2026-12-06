#!/usr/bin/env bash
# AWS Academy Learner Lab Ubuntu 22.04 EC2（x86_64）一鍵環境安裝與 24 容器部署腳本
# （plan_5gateways_aws.md §4.2）。
set -euo pipefail

PROJECT_HOME=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
NETWORK_HOME="${PROJECT_HOME}/network"
RUN_DIR="${PROJECT_HOME}/.run"

export FABRIC_SAMPLES_HOME="${FABRIC_SAMPLES_HOME:-${HOME}/fabric/fabric-samples}"
export PATH="${FABRIC_SAMPLES_HOME}/bin:/usr/local/go/bin:${PATH}"

echo "==> [1/6] 安裝並鎖定環境（Docker 25.0.5 / containerd 1.6.28 / Fabric 2.5.9 / Node 22 / Go / Python）"
chmod +x "${PROJECT_HOME}/quick_deploy/setup-env.sh" "${PROJECT_HOME}/deploy/refresh-tls.sh"
"${PROJECT_HOME}/quick_deploy/setup-env.sh"

echo "==> [2/6] 安裝 mocks/ Python 相依套件"
pip3 install --quiet -r "${PROJECT_HOME}/mocks/requirements.txt"

runWithDocker() {
  if docker info >/dev/null 2>&1; then
    "$@"
  else
    sg docker -c "$(printf '%q ' "$@")"
  fi
}

echo "==> [3/6] 啟動 19 個 Fabric 容器、建立通道並部署鏈碼"
if ! runWithDocker docker ps --format '{{.Names}}' | grep -q '^peer0\.reg\.vehiclenet\.tw$'; then
  runWithDocker bash -c "cd '${NETWORK_HOME}' && export FABRIC_SAMPLES_HOME='${FABRIC_SAMPLES_HOME}' PATH='${PATH}' && ./network.sh up && ./network.sh createChannel && ./scripts/deployCC.sh"
else
  echo "Fabric 網路已在運行中，略過初始化"
fi

echo "==> [4/6] 簽發含 EC2 Public IP SAN 的 Gateway TLS 憑證"
runWithDocker "${PROJECT_HOME}/deploy/refresh-tls.sh"

echo "==> [5/6] 建置並啟動 5 個獨立 Gateway 容器（gw-reg / gw-oem / gw-svc / gw-ins / gw-app）"
runWithDocker docker compose -f "${NETWORK_HOME}/compose/compose-gateways.yaml" up -d --build

echo "==> [6/6] 啟動 2 個外部系統模擬服務（EIR1 監理站 9001 -> 8081、EIR2 保險 9002 -> 8084）"
mkdir -p "${RUN_DIR}"
pkill -f "mocks\.monitoring_station\.app" 2>/dev/null || true
pkill -f "mocks\.insurance\.app" 2>/dev/null || true

cd "${PROJECT_HOME}"
setsid nohup env GATEWAY_INTERNAL_URL="http://127.0.0.1:8081" python3 -m mocks.monitoring_station.app 9001 >"${RUN_DIR}/mock-monitoring.log" 2>&1 </dev/null &
echo $! >"${RUN_DIR}/mock-monitoring.pid"

setsid nohup env GATEWAY_INTERNAL_URL="http://127.0.0.1:8084" python3 -m mocks.insurance.app 9002 >"${RUN_DIR}/mock-insurance.log" 2>&1 </dev/null &
echo $! >"${RUN_DIR}/mock-insurance.pid"

sleep 3
echo "==> 部署完成！目前容器清單："
runWithDocker docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
