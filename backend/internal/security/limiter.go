package security

import (
	"sync"
	"time"
)

const (
	LoginWindow = 5 * time.Minute
	loginLimit  = 5
)

type attempts struct {
	failures []time.Time
	inFlight int
}

type LoginLimiter struct {
	mu        sync.Mutex
	clients   map[string]*attempts
	nextSweep time.Time
}

func NewLoginLimiter() *LoginLimiter {
	return &LoginLimiter{clients: make(map[string]*attempts)}
}

func (l *LoginLimiter) Begin(ip string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	cutoff := now.Add(-LoginWindow)
	if !now.Before(l.nextSweep) {
		for key, client := range l.clients {
			client.prune(cutoff)
			if len(client.failures) == 0 && client.inFlight == 0 {
				delete(l.clients, key)
			}
		}
		l.nextSweep = now.Add(LoginWindow)
	}

	client := l.clients[ip]
	if client == nil {
		client = &attempts{}
		l.clients[ip] = client
	}
	client.prune(cutoff)
	if len(client.failures)+client.inFlight >= loginLimit {
		return false
	}
	client.inFlight++
	return true
}

func (l *LoginLimiter) Finish(ip string, failed bool, now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	client := l.clients[ip]
	client.inFlight--
	if failed {
		client.failures = append(client.failures, now)
	}
	if client.inFlight == 0 && len(client.failures) == 0 {
		delete(l.clients, ip)
	}
}

func (a *attempts) prune(cutoff time.Time) {
	keep := a.failures[:0]
	for _, when := range a.failures {
		if when.After(cutoff) {
			keep = append(keep, when)
		}
	}
	a.failures = keep
}
