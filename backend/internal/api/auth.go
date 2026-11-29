package api

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/TeemoSun/wearledger/internal/database"
	"github.com/TeemoSun/wearledger/internal/security"
	"golang.org/x/crypto/bcrypt"
)

const (
	accessCookie  = "wearledger_access"
	refreshCookie = "wearledger_refresh"
	refreshPath   = "/api/auth"
)

type session struct {
	user database.User
	id   string
}

type sessionKey struct{}

type authResponse struct {
	User      database.User `json:"user"`
	CSRFToken string        `json:"csrfToken"`
	Today     string        `json:"today"`
}

func (s *server) sessionResponse(user database.User, now time.Time) authResponse {
	return authResponse{
		User: user, CSRFToken: s.tokens.CSRF(user.ID, user.TokenVersion), Today: now.Format(database.DateLayout),
	}
}

func (s *server) requireSameOrigin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.network.SameOrigin(r) {
			problem(w, http.StatusForbidden, "请求来源与本站不一致")
			return
		}
		if !validText(r.UserAgent()) {
			problem(w, http.StatusBadRequest, invalidCharacters)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *server) accessSession(r *http.Request, now time.Time) (session, error) {
	cookie, err := r.Cookie(accessCookie)
	if err != nil {
		return session{}, database.ErrNotFound
	}
	claims, err := s.tokens.ParseAccess(cookie.Value, now)
	if err != nil {
		return session{}, database.ErrNotFound
	}
	user, err := s.db.SessionUser(r.Context(), claims.UserID, claims.TokenVersion, claims.SessionID, now.Unix())
	return session{user: user, id: claims.SessionID}, err
}

func (s *server) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		active, err := s.accessSession(r, s.now())
		if err != nil {
			s.authError(w, err)
			return
		}
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			if !s.requireCSRF(w, r, active.user) {
				return
			}
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), sessionKey{}, active)))
	})
}

func (s *server) requireCSRF(w http.ResponseWriter, r *http.Request, user database.User) bool {
	if !s.tokens.ValidCSRF(r.Header.Get("X-CSRF-Token"), user.ID, user.TokenVersion) {
		problem(w, http.StatusForbidden, "CSRF 令牌无效")
		return false
	}
	return true
}

func (s *server) authError(w http.ResponseWriter, err error) {
	if errors.Is(err, database.ErrNotFound) {
		problem(w, http.StatusUnauthorized, "请登录")
		return
	}
	internalError(w, err)
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if !decodeJSON(w, r, &input, false) {
		return
	}
	ip := s.network.ClientIP(r)
	if !s.limiter.Begin(ip, s.now()) {
		w.Header().Set("Retry-After", "300")
		problem(w, http.StatusTooManyRequests, "登录失败次数过多，请稍后再试")
		return
	}
	failed := false
	defer func() { s.limiter.Finish(ip, failed, s.now()) }()

	select {
	case s.bcryptSlot <- struct{}{}:
		defer func() { <-s.bcryptSlot }()
	default:
		w.Header().Set("Retry-After", "1")
		problem(w, http.StatusTooManyRequests, "登录请求过多，请稍后再试")
		return
	}

	user, err := s.db.UserByName(r.Context(), input.Username)
	hash := s.dummyHash
	if err == nil {
		hash = []byte(user.PasswordHash)
	} else if !errors.Is(err, database.ErrNotFound) {
		internalError(w, err)
		return
	}
	candidate := []byte(input.Password[:min(72, len(input.Password))])
	mismatch := bcrypt.CompareHashAndPassword(hash, candidate)
	if mismatch != nil || err != nil || len(input.Password) > 72 {
		failed = true
		problem(w, http.StatusUnauthorized, "用户名或密码错误")
		return
	}

	now := s.now()
	raw, refresh, err := s.newRefresh(r, now)
	if err != nil {
		internalError(w, err)
		return
	}
	refresh.SessionID = refresh.ID
	if err := s.db.CreateSession(r.Context(), user, refresh); err != nil {
		s.authError(w, err)
		return
	}
	s.issueSession(w, r, user, refresh.SessionID, raw, now)
}

func (s *server) newRefresh(r *http.Request, now time.Time) (string, database.RefreshToken, error) {
	raw, id, err := security.NewRefresh()
	return raw, database.RefreshToken{
		ID: id, Hash: security.HashRefresh(raw), UserAgent: r.UserAgent(),
		IP: s.network.ClientIP(r), ExpiresAt: now.Add(security.RefreshTTL).Unix(), CreatedAt: now.Unix(),
	}, err
}

func (s *server) refresh(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(refreshCookie)
	if err != nil || cookie.Value == "" {
		s.authError(w, database.ErrNotFound)
		return
	}
	now := s.now()
	raw, refresh, err := s.newRefresh(r, now)
	if err != nil {
		internalError(w, err)
		return
	}
	user, id, err := s.db.RotateRefresh(r.Context(), security.HashRefresh(cookie.Value), refresh)
	if err != nil {
		s.authError(w, err)
		return
	}
	s.issueSession(w, r, user, id, raw, now)
}

func (s *server) me(w http.ResponseWriter, r *http.Request) {
	active := r.Context().Value(sessionKey{}).(session)
	jsonResponse(w, http.StatusOK, s.sessionResponse(active.user, s.now()))
}

func (s *server) logout(w http.ResponseWriter, r *http.Request) {
	now := s.now()
	active, err := s.accessSession(r, now)
	if errors.Is(err, database.ErrNotFound) {
		if cookie, cookieErr := r.Cookie(refreshCookie); cookieErr == nil {
			active.user, active.id, err = s.db.RefreshUser(r.Context(), security.HashRefresh(cookie.Value), now.Unix())
		}
	}
	if err == nil {
		if !s.requireCSRF(w, r, active.user) {
			return
		}
		if err := s.db.RevokeSession(r.Context(), active.user.ID, active.id, now.Unix()); err != nil {
			internalError(w, err)
			return
		}
	} else if !errors.Is(err, database.ErrNotFound) {
		internalError(w, err)
		return
	}

	s.setCookie(w, r, accessCookie, "", "/", -1, time.Unix(1, 0))
	s.setCookie(w, r, refreshCookie, "", refreshPath, -1, time.Unix(1, 0))
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) issueSession(w http.ResponseWriter, r *http.Request, user database.User, id, refresh string, now time.Time) {
	access, err := s.tokens.Access(user.ID, user.TokenVersion, id, now)
	if err != nil {
		internalError(w, err)
		return
	}
	s.setCookie(w, r, accessCookie, access, "/", int(security.AccessTTL.Seconds()), now.Add(security.AccessTTL))
	s.setCookie(w, r, refreshCookie, refresh, refreshPath, int(security.RefreshTTL.Seconds()), now.Add(security.RefreshTTL))
	jsonResponse(w, http.StatusOK, s.sessionResponse(user, now))
}

func (s *server) setCookie(w http.ResponseWriter, r *http.Request, name, value, path string, maxAge int, expires time.Time) {
	secure := s.cfg.CookieSecure == "true" || (s.cfg.CookieSecure == "auto" && s.network.Scheme(r) == "https")
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: path, MaxAge: maxAge, Expires: expires,
		HttpOnly: true, Secure: secure, SameSite: http.SameSiteLaxMode,
	})
}
