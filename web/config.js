// 五組織獨立 Gateway 動態路由設定（plan_5gateways_aws.md §3.1）。
// 自動以 window.location.hostname 組合五個 Gateway 位址：本機為 localhost、
// 上 AWS 自動切為 EC2 IP，無須手動改碼。
(function () {
  const HOST = window.location.hostname || 'localhost';
  window.GATEWAY_ENDPOINTS = {
    REG: `https://${HOST}:8441`,
    OEM: `https://${HOST}:8442`,
    SVC: `https://${HOST}:8443`,
    INS: `https://${HOST}:8444`,
    APP: `https://${HOST}:8445`,
  };
})();
