package contract

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"testing"

	"github.com/cloudflare/circl/sign/mldsa/mldsa65"
)

// BenchmarkVerify_MLDSA65 量測與鏈碼 AddMaintenance 相同路徑之 ML-DSA-65 驗章成本（含公鑰反序列化與 hex 解碼）。
func BenchmarkVerify_MLDSA65(b *testing.B) {
	pub, priv, err := mldsa65.GenerateKey(rand.Reader)
	if err != nil {
		b.Fatalf("mldsa65.GenerateKey failed: %v", err)
	}
	pubBytes, err := pub.MarshalBinary()
	if err != nil {
		b.Fatalf("pub.MarshalBinary failed: %v", err)
	}
	msg := maintenanceAuthorizationMessage(
		"VIN-BENCH-00000001",
		"OIL_CHANGE",
		50000,
		"Caliper 效能測試保養紀錄 #1",
	)
	sig := make([]byte, mldsa65.SignatureSize)
	if err := mldsa65.SignTo(priv, msg, nil, false, sig); err != nil {
		b.Fatalf("mldsa65.SignTo failed: %v", err)
	}
	pubHex := hex.EncodeToString(pubBytes)
	sigHex := hex.EncodeToString(sig)

	b.ReportMetric(float64(len(pubBytes)), "pk_bytes")
	b.ReportMetric(float64(len(sig)), "sig_bytes")
	b.ResetTimer()

	for i := 0; i < b.N; i++ {
		rawPK, err := hex.DecodeString(pubHex)
		if err != nil {
			b.Fatal(err)
		}
		var pk mldsa65.PublicKey
		if err := pk.UnmarshalBinary(rawPK); err != nil {
			b.Fatal(err)
		}
		rawSig, err := hex.DecodeString(sigHex)
		if err != nil {
			b.Fatal(err)
		}
		if !mldsa65.Verify(&pk, msg, nil, rawSig) {
			b.Fatal("mldsa65.Verify returned false")
		}
	}
}

// BenchmarkVerify_MLDSA65_PureVerify 僅量測純密碼學 Verify 運算（不含 hex 解碼與 Unmarshal）。
func BenchmarkVerify_MLDSA65_PureVerify(b *testing.B) {
	pub, priv, err := mldsa65.GenerateKey(rand.Reader)
	if err != nil {
		b.Fatal(err)
	}
	msg := maintenanceAuthorizationMessage("VIN-BENCH-00000001", "OIL_CHANGE", 50000, "benchmark")
	sig := make([]byte, mldsa65.SignatureSize)
	if err := mldsa65.SignTo(priv, msg, nil, false, sig); err != nil {
		b.Fatal(err)
	}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if !mldsa65.Verify(pub, msg, nil, sig) {
			b.Fatal("mldsa65.Verify returned false")
		}
	}
}

// BenchmarkSign_MLDSA65 量測車主端 ML-DSA-65 簽章成本。
func BenchmarkSign_MLDSA65(b *testing.B) {
	_, priv, err := mldsa65.GenerateKey(rand.Reader)
	if err != nil {
		b.Fatal(err)
	}
	msg := maintenanceAuthorizationMessage("VIN-BENCH-00000001", "OIL_CHANGE", 50000, "benchmark")
	sig := make([]byte, mldsa65.SignatureSize)

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if err := mldsa65.SignTo(priv, msg, nil, false, sig); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkVerify_ECDSA_P256 傳統橢圓曲線（ECDSA P-256）對照組。
func BenchmarkVerify_ECDSA_P256(b *testing.B) {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		b.Fatal(err)
	}
	msg := maintenanceAuthorizationMessage("VIN-BENCH-00000001", "OIL_CHANGE", 50000, "benchmark")
	digest := sha256.Sum256(msg)
	sig, err := ecdsa.SignASN1(rand.Reader, priv, digest[:])
	if err != nil {
		b.Fatal(err)
	}

	b.ReportMetric(65, "pk_bytes")
	b.ReportMetric(float64(len(sig)), "sig_bytes")
	b.ResetTimer()

	for i := 0; i < b.N; i++ {
		d := sha256.Sum256(msg)
		if !ecdsa.VerifyASN1(&priv.PublicKey, d[:], sig) {
			b.Fatal("ecdsa.VerifyASN1 returned false")
		}
	}
}

// BenchmarkSign_ECDSA_P256 傳統 ECDSA P-256 簽章對照組。
func BenchmarkSign_ECDSA_P256(b *testing.B) {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		b.Fatal(err)
	}
	msg := maintenanceAuthorizationMessage("VIN-BENCH-00000001", "OIL_CHANGE", 50000, "benchmark")

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		d := sha256.Sum256(msg)
		if _, err := ecdsa.SignASN1(rand.Reader, priv, d[:]); err != nil {
			b.Fatal(err)
		}
	}
}
