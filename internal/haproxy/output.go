package haproxy

import "strings"

const maxOutputBytes = 16000

func trimOutput(value string) string {
	value = strings.TrimSpace(value)
	if len(value) <= maxOutputBytes {
		return value
	}
	return value[:maxOutputBytes] + "\n... output truncated"
}
