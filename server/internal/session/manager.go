package session

import (
	"errors"
	"fmt"
	"sync"

	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"

	"m1k1o/neko/internal/types"
	"m1k1o/neko/internal/utils"
)

func New(capture types.CaptureManager) *SessionManager {
	return &SessionManager{
		logger:        log.With().Str("module", "session").Logger(),
		host:          "",
		capture:       capture,
		eventsChannel: make(chan types.SessionEvent, 10),
		members:       make(map[string]*Session),
	}
}

type SessionManager struct {
	mu            sync.Mutex
	logger        zerolog.Logger
	host          string
	capture       types.CaptureManager
	members       map[string]*Session
	eventsChannel chan types.SessionEvent
	// TODO: Handle locks in sessions as flags.
	controlLocked bool
}

func (manager *SessionManager) New(id string, admin bool, chatOnly bool, socket types.WebSocket) types.Session {
	session := &Session{
		id:        id,
		admin:     admin,
		chatonly:  chatOnly,
		manager:   manager,
		socket:    socket,
		logger:    manager.logger.With().Str("id", id).Logger(),
		connected: false,
	}

	manager.mu.Lock()
	manager.members[id] = session
	manager.capture.Audio().AddListener()
	manager.capture.Video().AddListener()
	manager.mu.Unlock()

	manager.eventsChannel <- types.SessionEvent{
		Type:    types.SESSION_CREATED,
		Id:      id,
		Session: session,
	}

	return session
}

func (manager *SessionManager) HasHost() bool {
	return manager.host != ""
}

func (manager *SessionManager) IsHost(id string) bool {
	return manager.host == id
}

func (manager *SessionManager) SetHost(id string) error {
	manager.mu.Lock()
	_, ok := manager.members[id]
	manager.mu.Unlock()

	if ok {
		manager.host = id

		manager.eventsChannel <- types.SessionEvent{
			Type: types.SESSION_HOST_SET,
			Id:   id,
		}

		return nil
	}

	return fmt.Errorf("invalid session id %s", id)
}

func (manager *SessionManager) GetHost() (types.Session, bool) {
	manager.mu.Lock()
	defer manager.mu.Unlock()

	host, ok := manager.members[manager.host]
	return host, ok
}

func (manager *SessionManager) ClearHost() {
	id := manager.host
	manager.host = ""

	manager.eventsChannel <- types.SessionEvent{
		Type: types.SESSION_HOST_CLEARED,
		Id:   id,
	}
}

func (manager *SessionManager) Has(id string) bool {
	manager.mu.Lock()
	defer manager.mu.Unlock()

	_, ok := manager.members[id]
	return ok
}

func (manager *SessionManager) Get(id string) (types.Session, bool) {
	manager.mu.Lock()
	defer manager.mu.Unlock()

	session, ok := manager.members[id]
	return session, ok
}

// TODO: Handle locks in sessions as flags.
func (manager *SessionManager) SetControlLocked(locked bool) {
	manager.controlLocked = locked
}

func (manager *SessionManager) CanControl(id string) bool {
	session, ok := manager.Get(id)
	return ok && (!manager.controlLocked || session.Admin())
}

func (manager *SessionManager) Admins() []*types.Member {
	manager.mu.Lock()
	defer manager.mu.Unlock()

	members := []*types.Member{}
	for _, session := range manager.members {
		if !session.connected || !session.admin {
			continue
		}

		member := session.Member()
		if member != nil {
			members = append(members, member)
		}
	}

	return members
}

func (manager *SessionManager) Members() []*types.Member {
	manager.mu.Lock()
	defer manager.mu.Unlock()

	members := []*types.Member{}
	for _, session := range manager.members {
		if !session.connected {
			continue
		}

		member := session.Member()
		if member != nil {
			members = append(members, member)
		}
	}
	return members
}

func (manager *SessionManager) Destroy(id string) {
	manager.mu.Lock()
	session, ok := manager.members[id]
	if ok {
		err := session.destroy()
		delete(manager.members, id)

		manager.capture.Audio().RemoveListener()
		manager.capture.Video().RemoveListener()
		manager.mu.Unlock()

		manager.eventsChannel <- types.SessionEvent{
			Type:    types.SESSION_DESTROYED,
			Id:      id,
			Session: session,
		}
		manager.logger.Err(err).Str("session_id", id).Msg("destroying session")
		return
	}

	manager.mu.Unlock()
}

func (manager *SessionManager) Clear() error {
	return nil
}

func (manager *SessionManager) Broadcast(v interface{}, exclude interface{}) error {
	return manager.broadcast(v, exclude, false)
}

func (manager *SessionManager) AdminBroadcast(v interface{}, exclude interface{}) error {
	return manager.broadcast(v, exclude, true)
}

// broadcast sends v to every connected (admin) session. A failed send to one
// session (e.g. a client whose network just dropped) must not stop delivery to
// the others, so errors are collected and the loop always runs to the end.
// Sending happens outside the manager lock: a slow or dead socket must not
// block joins, leaves and every other broadcast while it times out.
func (manager *SessionManager) broadcast(v interface{}, exclude interface{}, adminOnly bool) error {
	manager.mu.Lock()
	targets := make([]*Session, 0, len(manager.members))
	for id, session := range manager.members {
		if !session.connected || (adminOnly && !session.admin) {
			continue
		}

		if exclude != nil {
			if in, _ := utils.ArrayIn(id, exclude); in {
				continue
			}
		}

		targets = append(targets, session)
	}
	manager.mu.Unlock()

	var errs []error
	for _, session := range targets {
		if err := session.Send(v); err != nil {
			manager.logger.Warn().Err(err).Str("session_id", session.id).Msg("broadcast to session failed")
			errs = append(errs, err)
		}
	}

	return errors.Join(errs...)
}

func (manager *SessionManager) GetEventsChannel() chan types.SessionEvent {
	return manager.eventsChannel
}
