import { useCallback, useEffect, useState } from 'react'
import {
  ApiError,
  applyConfig,
  getBackup,
  getConfig,
  reloadHaproxy,
  validateConfig,
} from '@/api/haproxy'
import type {
  ApplyResponse,
  BusyState,
  ConfigResponse,
  ReloadResponse,
  StatusMessage,
  ValidationResponse,
} from '@/types/haproxy'

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export function useHAProxyConfig() {
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [revision, setRevision] = useState('')
  const [meta, setMeta] = useState<ConfigResponse | null>(null)
  const [busy, setBusy] = useState<BusyState>('load')
  const [status, setStatus] = useState<StatusMessage | null>(null)
  const [validation, setValidation] = useState<ValidationResponse | null>(null)
  const [reloadResult, setReloadResult] = useState<ReloadResponse | null>(null)
  const [rollbackReload, setRollbackReload] = useState<ReloadResponse | null>(
    null,
  )
  const [backup, setBackup] = useState<string | null>(null)

  const loadFromDisk = useCallback(async () => {
    try {
      const data = await getConfig()
      setMeta(data)
      setContent(data.content)
      setSaved(data.content)
      setRevision(data.revision)
      setValidation(null)
      setReloadResult(null)
      setRollbackReload(null)
      setBackup(null)
      setStatus({
        kind: 'info',
        text: data.configExists
          ? 'Config loaded from disk.'
          : 'Config file does not exist yet. Write a config, then apply it.',
      })
    } catch (error) {
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }, [])

  useEffect(() => {
    // State updates happen after the awaited request, not synchronously.
    // oxlint-disable-next-line react/set-state-in-effect
    void loadFromDisk()
  }, [loadFromDisk])

  async function loadFile() {
    setBusy('load')
    await loadFromDisk()
  }

  async function loadBackup(name: string) {
    setBusy('load')
    try {
      const { content: backupContent } = await getBackup(name)
      setContent(backupContent)
      setValidation(null)
      setStatus({
        kind: 'info',
        text: 'Backup loaded into the editor. Review the diff, then apply it.',
      })
    } catch (error) {
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  // Keeps the edits but compares them with the new file, so the user reviews
  // the other change before a second apply can replace it.
  async function rebaseOnDisk() {
    const data = await getConfig()
    setMeta(data)
    setSaved(data.content)
    setRevision(data.revision)
    setStatus({
      kind: 'error',
      text: 'haproxy.cfg changed on disk since you loaded it, so nothing was applied. Your edits are kept. Check the diff against the new file: applying again replaces it.',
    })
  }

  async function validate() {
    setBusy('validate')
    setValidation(null)
    try {
      const result = await validateConfig(content)
      setValidation(result)
      setStatus({
        kind: result.ok ? 'success' : 'error',
        text: result.ok ? 'Config is valid.' : 'Config is invalid.',
      })
    } catch (error) {
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  async function apply() {
    setBusy('apply')
    setValidation(null)
    setReloadResult(null)
    setRollbackReload(null)
    setBackup(null)
    try {
      const result: ApplyResponse = await applyConfig(content, revision)
      setSaved(content)
      setRevision(result.revision)
      setMeta((current) =>
        current ? { ...current, configExists: true } : current,
      )
      setValidation(result.validation)
      setReloadResult(result.reload)
      setBackup(result.backup)
      setStatus({
        kind: 'success',
        text: 'Config applied and HAProxy reloaded successfully.',
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          await rebaseOnDisk()
        } catch {
          setStatus({ kind: 'error', text: errorText(error) })
        }
        return
      }
      if (error instanceof ApiError && error.payload) {
        if (error.payload.validation) setValidation(error.payload.validation)
        if (error.payload.reload) setReloadResult(error.payload.reload)
        if (error.payload.rollbackReload) {
          setRollbackReload(error.payload.rollbackReload)
        }
        if (error.payload.backup !== undefined) setBackup(error.payload.backup)
        if (error.payload.reload && !error.payload.rolledBack) {
          // The write succeeded; only the reload (and rollback) failed.
          setSaved(content)
          setRevision(error.payload.revision ?? '')
          setMeta((current) =>
            current ? { ...current, configExists: true } : current,
          )
        }
      }
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  async function reload() {
    setBusy('reload')
    setReloadResult(null)
    setRollbackReload(null)
    try {
      const result = await reloadHaproxy()
      setReloadResult(result)
      setStatus({
        kind: 'success',
        text: result.ok ? 'HAProxy reload succeeded.' : 'HAProxy reload failed.',
      })
    } catch (error) {
      if (error instanceof ApiError && error.payload?.reload) {
        setReloadResult(error.payload.reload)
      }
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  return {
    content,
    saved,
    setContent,
    meta,
    busy,
    status,
    validation,
    reloadResult,
    rollbackReload,
    backup,
    dirty: content !== saved,
    loadFile,
    loadBackup,
    validate,
    apply,
    reload,
  }
}
