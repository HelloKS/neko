package handler

import (
	"m1k1o/neko/internal/types"
	"m1k1o/neko/internal/types/event"
	"m1k1o/neko/internal/types/message"
)

func (h *MessageHandler) chat(id string, session types.Session, payload *message.ChatReceive) error {
	if session.Muted() {
		return nil
	}

	msg := h.chatLog.Add(message.ChatSend{
		Event:       event.CHAT_MESSAGE,
		Content:     payload.Content,
		ID:          id,
		DisplayName: session.Name(),
	})

	if err := h.sessions.Broadcast(msg, nil); err != nil {
		h.logger.Warn().Err(err).Msgf("broadcasting event %s has failed", event.CHAT_MESSAGE)
		return err
	}
	return nil
}

// chatHistoryRequest sends a reconnecting client the messages it missed.
func (h *MessageHandler) chatHistoryRequest(session types.Session, payload *message.ChatHistoryReceive) error {
	return session.Send(message.ChatHistorySend{
		Event:    event.CHAT_HISTORY,
		Messages: h.chatLog.Since(payload.Since),
	})
}

func (h *MessageHandler) chatEmote(id string, session types.Session, payload *message.EmoteReceive) error {
	if session.Muted() {
		return nil
	}

	if err := h.sessions.Broadcast(
		message.EmoteSend{
			Event: event.CHAT_EMOTE,
			Emote: payload.Emote,
			ID:    id,
		}, nil); err != nil {
		h.logger.Warn().Err(err).Msgf("broadcasting event %s has failed", event.CONTROL_RELEASE)
		return err
	}
	return nil
}
