# mod-pqc-auth

CAF-26M 官方後量子安全模組，提供兩層後量子密碼防護：

1. **應用層簽章驗證（NIST FIPS 204 / ML-DSA-65）**：透過 `core/pkg/pqcledger` 提供公鑰登記（持有證明）、版本化換鑰、治理組織強制重綁與交易授權驗章。
2. **傳輸邊界加密（TLS 1.3 X25519MLKEM768）**：於產生的 Gateway 容器與 TLS 邊界啟用混合後量子金鑰交換。
