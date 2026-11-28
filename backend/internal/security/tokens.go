package security

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"strconv"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	AccessTTL  = 30 * time.Minute
	RefreshTTL = 30 * 24 * time.Hour
)

type Tokens struct {
	key []byte
}

func NewTokens(secret string) Tokens {
	return Tokens{key: []byte(secret)}
}

type Claims struct {
	UserID       int64  `json:"uid"`
	TokenVersion int64  `json:"ver"`
	SessionID    string `json:"sid"`
	jwt.RegisteredClaims
}

func (t Tokens) Access(userID, version int64, sessionID string, now time.Time) (string, error) {
	claims := Claims{
		UserID: userID, TokenVersion: version, SessionID: sessionID,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   strconv.FormatInt(userID, 10),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(AccessTTL)),
		},
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(t.key)
}

func (t Tokens) ParseAccess(value string, now time.Time) (Claims, error) {
	var claims Claims
	_, err := jwt.ParseWithClaims(value, &claims, func(*jwt.Token) (any, error) { return t.key, nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithExpirationRequired(), jwt.WithIssuedAt(), jwt.WithTimeFunc(func() time.Time { return now }))
	if err == nil && (claims.UserID <= 0 || claims.TokenVersion <= 0 || claims.SessionID == "" || claims.Subject != strconv.FormatInt(claims.UserID, 10)) {
		err = fmt.Errorf("invalid access claims")
	}
	return claims, err
}

func (t Tokens) CSRF(userID, version int64) string {
	mac := hmac.New(sha256.New, t.key)
	io.WriteString(mac, strconv.FormatInt(userID, 10)+":"+strconv.FormatInt(version, 10))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (t Tokens) ValidCSRF(value string, userID, version int64) bool {
	return hmac.Equal([]byte(value), []byte(t.CSRF(userID, version)))
}

func NewRefresh() (raw, id string, err error) {
	var data [48]byte
	if _, err := rand.Read(data[:]); err != nil {
		return "", "", err
	}
	return base64.RawURLEncoding.EncodeToString(data[:32]), hex.EncodeToString(data[32:]), nil
}

func HashRefresh(raw string) string {
	hash := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(hash[:])
}
