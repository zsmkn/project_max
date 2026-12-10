# mod-webhook-dispatcher

**事件驅動 Webhook 通知轉接器（Discord / Slack / LINE）**（類別：`integration`）

橋接鏈碼事件與外部通訊平台，支援異常扣分即時告警、HoYo Hub Discord 機器人排行榜通知與失敗指數退避重試。

## 實作與整合說明

- 可直接串接 HoYo Hub 的 Discord Bot API 與企業告警群組。
- 保留鍵值命名空間：`WHK:`
- 相依模組：`mod-sse-events`
- 互斥模組：無
