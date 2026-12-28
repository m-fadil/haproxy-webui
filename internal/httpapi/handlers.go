package httpapi

import (
	"encoding/json"
	"errors"
	"mime"
	"net"
	"net/http"
	"os"
	"strconv"

	"haproxy-webui/internal/haproxy"
	"haproxy-webui/internal/hostinfo"
)

const maxBodyBytes = 2 << 20

type contentRequest struct {
	Content string `json:"content"`
	// BaseRevision is optional and only used by apply.
	BaseRevision *string `json:"baseRevision"`
}

type connectionRequest struct {
	Address string `json:"address"`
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
	RollbackError  string              `json:"rollbackError,omitempty"`
	Backup         *string             `json:"backup"`
	Revision       string              `json:"revision,omitempty"`
	RolledBack     bool                `json:"rolledBack"`
}

type reloadErrorResponse struct {
	Error  string         `json:"error"`
	Reload haproxy.Reload `json:"reload"`
}

func (s *server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *server) handleConfig(w http.ResponseWriter, _ *http.Request) {
	read, err := s.manager.Read()
	if err != nil {
		s.logger.Error("read config", "error", err)
		writeError(w, http.StatusInternalServerError, "Failed to read config.")
		return
	}
	writeJSON(w, http.StatusOK, configResponse{
		Meta:       s.manager.Meta(),
		ReadResult: read,
	})
}

func (s *server) handleBackups(w http.ResponseWriter, _ *http.Request) {
	backups, err := s.manager.Backups()
	if err != nil {
		s.logger.Error("list backups", "error", err)
		writeError(w, http.StatusInternalServerError, "Failed to list backups.")
		return
	}
	writeJSON(w, http.StatusOK, backups)
}

func (s *server) handleBackup(w http.ResponseWriter, r *http.Request) {
	content, err := s.manager.ReadBackup(r.PathValue("name"))
	if errors.Is(err, os.ErrNotExist) {
		writeError(w, http.StatusNotFound, "Backup not found.")
		return
	}
	if err != nil {
		s.logger.Error("read backup", "error", err)
		writeError(w, http.StatusInternalServerError, "Failed to read backup.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"content": content})
}

func (s *server) handleDeleteBackup(w http.ResponseWriter, r *http.Request) {
	err := s.manager.DeleteBackup(r.PathValue("name"))
	if errors.Is(err, os.ErrNotExist) {
		writeError(w, http.StatusNotFound, "Backup not found.")
		return
	}
	if err != nil {
		s.logger.Error("delete backup", "error", err)
		writeError(w, http.StatusInternalServerError, "Failed to delete backup.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) handleValidate(w http.ResponseWriter, r *http.Request) {
	request, ok := decodeBody[contentRequest](w, r)
	if !ok {
		return
	}

	validation, err := s.manager.Validate(r.Context(), request.Content)
	if err != nil {
		s.logger.Error("validate config", "error", err)
		writeError(w, http.StatusInternalServerError, "Failed to validate config.")
		return
	}
	writeJSON(w, http.StatusOK, validation)
}

func (s *server) handleApply(w http.ResponseWriter, r *http.Request) {
	request, ok := decodeBody[contentRequest](w, r)
	if !ok {
		return
	}

	result, err := s.manager.Apply(r.Context(), request.Content, request.BaseRevision)
	switch {
	case err == nil:
		writeJSON(w, http.StatusOK, result)
	case errors.Is(err, haproxy.ErrInvalidConfig):
		writeJSON(w, http.StatusBadRequest, applyErrorResponse{
			Error:      "Config is invalid; the file was not changed.",
			Validation: &result.Validation,
			Backup:     result.Backup,
		})
	case errors.Is(err, haproxy.ErrStaleConfig):
		writeError(w, http.StatusConflict, "The config file changed on disk since it was loaded; nothing was written.")
	case errors.Is(err, haproxy.ErrReloadFailed):
		message := "Reload failed; the previous config was restored."
		switch {
		case result.RollbackError != "":
			message = "Reload failed and restoring the previous config failed; the new config remains on disk: " + result.RollbackError
		case !result.RolledBack:
			message = "Reload failed; the new config remains on disk because there was no previous config."
		}
		writeJSON(w, http.StatusBadGateway, applyErrorResponse{
			Error:          message,
			Validation:     &result.Validation,
			Reload:         &result.Reload,
			RollbackReload: result.RollbackReload,
			RollbackError:  result.RollbackError,
			Backup:         result.Backup,
			Revision:       result.Revision,
			RolledBack:     result.RolledBack,
		})
	default:
		s.logger.Error("apply config", "error", err)
		writeError(w, http.StatusInternalServerError, "Failed to apply config.")
	}
}

func (s *server) handleReload(w http.ResponseWriter, r *http.Request) {
	result := s.manager.Reload(r.Context())
	if result.OK {
		writeJSON(w, http.StatusOK, result)
		return
	}
	writeJSON(w, http.StatusBadGateway, reloadErrorResponse{
		Error:  "HAProxy reload failed.",
		Reload: result,
	})
}

func (s *server) handleNetwork(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, hostinfo.Detect(r.Context()))
}

func (s *server) handleTestConnection(w http.ResponseWriter, r *http.Request) {
	request, ok := decodeBody[connectionRequest](w, r)
	if !ok {
		return
	}
	host, port, err := net.SplitHostPort(request.Address)
	number, portErr := strconv.ParseUint(port, 10, 16)
	if err != nil || portErr != nil || host == "" || number == 0 {
		writeError(w, http.StatusBadRequest, "Address must be host:port.")
		return
	}
	writeJSON(w, http.StatusOK, hostinfo.Connect(r.Context(), request.Address))
}

func (s *server) handleAPINotFound(w http.ResponseWriter, _ *http.Request) {
	writeError(w, http.StatusNotFound, "API endpoint not found.")
}

func decodeBody[T any](w http.ResponseWriter, r *http.Request) (T, bool) {
	var request T
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "Content-Type must be application/json.")
		return request, false
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(&request); err != nil {
		var maxBytesError *http.MaxBytesError
		if errors.As(err, &maxBytesError) {
			writeError(w, http.StatusRequestEntityTooLarge, "Request body is too large.")
			return request, false
		}
		writeError(w, http.StatusBadRequest, "Invalid JSON body.")
		return request, false
	}
	return request, true
}
