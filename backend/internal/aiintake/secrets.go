package aiintake

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
)

type Secrets struct {
	aead cipher.AEAD
}

func NewSecrets(seed string) (*Secrets, error) {
	kdf := hmac.New(sha256.New, []byte(seed))
	kdf.Write([]byte("wearledger/ai-provider-credential/v1"))
	block, err := aes.NewCipher(kdf.Sum(nil))
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Secrets{aead: aead}, nil
}

func (s *Secrets) Seal(key, endpoint string) (string, error) {
	nonce := make([]byte, s.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	sealed := s.aead.Seal(nonce, nonce, []byte(key), []byte(endpoint))
	return base64.RawStdEncoding.EncodeToString(sealed), nil
}

func (s *Secrets) Open(sealed, endpoint string) (string, error) {
	raw, err := base64.RawStdEncoding.DecodeString(sealed)
	size := s.aead.NonceSize()
	if err != nil || len(raw) < size {
		return "", errors.New("请重新保存视觉模型的 API Key")
	}
	plain, err := s.aead.Open(nil, raw[:size], raw[size:], []byte(endpoint))
	if err != nil {
		return "", errors.New("请重新保存视觉模型的 API Key")
	}
	return string(plain), nil
}
