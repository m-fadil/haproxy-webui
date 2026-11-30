package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"

	"haproxy-webui/internal/haproxy"
)

const maxBodyBytes = 2 << 20

type contentRequest struct {
	Content string `json:"content"`
}

type configResponse struct {
	haproxy.Meta
	haproxy.ReadResult
}

type applyErrorResponse struct {
	Error          string              `json:"error"`
	Validation     *haproxy.Validation `json:"validation,omitempty"`
	Reload         *haproxy.Reload     `json:"reload,omitempty"`
	RollbackReload *haproxy.Reload     `json:"rollbackReload,omitempty"`
	Backup         *string             `json:"backup"`
	RolledBack     bool                `json:"rolledBack"`
}

func (s *server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.manager.Meta())
}

func (s *server) handleConfig(w http.ResponseWriter, _ *http.Request) {
	read, err := s.manager.Read()
	if err != nil {
		s.logger.Error("read config", "error", err)
		writeError(w, http.StatusInternalServerError, "Gagal membaca config.")
		return
	}
	writeJSON(w, http.StatusOK, configResponse{
		Meta:       s.manager.Meta(),
		ReadResult: read,
	})
}

func (s *server) handleValidate(w http.ResponseWriter, r *http.Request) {
	content, ok := decodeContent(w, r)
	if !ok {
		return
	}

	validation, err := s.manager.Validate(r.Context(), content)
	if err != nil {
		s.logger.Error("validate config", "error", err)
		writeError(w, http.StatusInternalServerError, "Gagal memvalidasi config.")
		return
	}
	writeJSON(w, http.StatusOK, validation)
}

func (s *server) handleApply(w http.ResponseWriter, r *http.Request) {
	content, ok := decodeContent(w, r)
	if !ok {
		return
	}

	result, err := s.manager.Apply(r.Context(), content)
	switch {
	case err == nil:
		writeJSON(w, http.StatusOK, result)
	case errors.Is(err, haproxy.ErrInvalidConfig):
		writeJSON(w, http.StatusBadRequest, applyErrorResponse{
			Error:      "Config tidak valid; file tidak diubah.",
			Validation: &result.Validation,
			Backup:     result.Backup,
		})
	case errors.Is(err, haproxy.ErrReloadFailed):
		message := "Reload gagal; config lama dikembalikan."
		if !result.RolledBack {
			message = "Reload gagal; config baru tetap di disk karena tidak ada config lama."
		}
		writeJSON(w, http.StatusBadGateway, applyErrorResponse{
			Error:          message,
			Validation:     &result.Validation,
			Reload:         &result.Reload,
			RollbackReload: result.RollbackReload,
			Backup:         result.Backup,
			RolledBack:     result.RolledBack,
		})
	default:
		s.logger.Error("apply config", "error", err)
		writeError(w, http.StatusInternalServerError, "Gagal menerapkan config.")
	}
}

func (s *server) handleReload(w http.ResponseWriter, r *http.Request) {
	result := s.manager.Reload(r.Context())
	if result.OK {
		writeJSON(w, http.StatusOK, result)
		return
	}
	writeJSON(w, http.StatusBadGateway, result)
}

func (s *server) handleAPINotFound(w http.ResponseWriter, _ *http.Request) {
	writeError(w, http.StatusNotFound, "Endpoint API tidak ditemukan.")
}

func decodeContent(w http.ResponseWriter, r *http.Request) (string, bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	var request contentRequest
	if err := decoder.Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "Body JSON tidak valid.")
		return "", false
	}
	return request.Content, true
}
