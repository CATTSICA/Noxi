'use client'
import { BusyMark, Count, LoadingPage, Placeholder, SuccessMark } from './motion'
import { useEffect, useRef, useState } from 'react'
import {
  Activity, Cloud, Download, FileCheck, HardDrive, Languages, RefreshCw, ShieldCheck,
} from 'lucide-react'
import type { Cloud as Sync } from './sync'
import type { StorageReport } from './api/health/storage'
import { accountDisplay } from './account-display'
import { backupStatus, lastExport, matchesExport, prepareBackup, type BackupReceipt } from './backup'
import { usageFor } from './usage'

const number = (value: number) => value.toLocaleString('en-GB')
function bytes(value?: number) {
  if (value === undefined || !Number.isFinite(value)) return 'Unavailable'
  const unit = Math.min(4, Math.floor(Math.log(Math.max(1, value)) / Math.log(1024)))
  return (value / 1024 ** unit).toLocaleString('en-GB', { maximumFractionDigits: 2 }) +
    ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit]
}
function time(value: number) {
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
}

function StoragePanel() {
  const [report, setReport] = useState<StorageReport | null>(null)
  const [device, setDevice] = useState<StorageEstimate>({})
  const [loading, setLoading] = useState(true)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timeout = setTimeout(() => controller.abort(), 25000)
    let active = true
    async function check() {
      setLoading(true)
      try {
        const estimate = await navigator.storage?.estimate?.()
        if (active) setDevice(estimate || {})
      } catch {
        if (active) setDevice({})
      }
      try {
        const response = await fetch('/api/health', { cache: 'no-store', signal })
        if (!response.ok) throw Error()
        const data = await response.json() as StorageReport
        if (active) setReport(data)
      } catch {
        if (active) setReport(null)
      } finally {
        clearTimeout(timeout)
        if (active) setLoading(false)
      }
    }
    void check()
    return () => {
      active = false
      clearTimeout(timeout)
      controller.abort()
    }
  }, [attempt])
  const library = report?.library
  const records = report?.records
  const translations = report?.translations
  const total = library && records && translations
    ? library.textBytes + library.coverBytes + records.bytes + translations.bytes
    : undefined
  return (
    <section className="panel monitorCard storageCard">
      <div className="row spread">
        <h2><HardDrive /> Storage</h2>
        <button className="link" disabled={loading} onClick={() => retry((n) => n + 1)}>
          {loading ? <BusyMark /> : <RefreshCw />} Refresh
        </button>
      </div>
      <h3>Account data</h3>
      <strong className="monitorNumber">{loading ? <Placeholder label="Checking…" /> : bytes(total)}</strong>
      {!loading && total === undefined && (
        <p role="status">Some storage figures are unavailable. Refresh to try again.</p>
      )}
      <dl>
        <div><dt>Imported texts{library && ' · ' + number(library.texts)}</dt><dd>{loading && !report ? <Placeholder label="Checking…" /> : bytes(library?.textBytes)}</dd></div>
        <div><dt>Cover images{library && ' · ' + number(library.covers)}</dt><dd>{loading && !report ? <Placeholder label="Checking…" /> : bytes(library?.coverBytes)}</dd></div>
        <div><dt>Account records</dt><dd>{loading && !report ? <Placeholder label="Checking…" /> : bytes(records?.bytes)}</dd></div>
        <div><dt>Cached translations{translations && ' · ' + number(translations.entries)}</dt><dd>{loading && !report ? <Placeholder label="Checking…" /> : bytes(translations?.bytes)}</dd></div>
      </dl>
      <p>Approximate data size, excluding database indexes and overhead.</p>
      {report && <small>Checked {time(report.checkedAt)}</small>}
      <h3>This browser</h3>
      {device.usage !== undefined && device.quota ? (
        <>
          <div className="row spread">
            <strong>{bytes(device.usage)} used</strong>
            <span>{bytes(device.quota)} quota</span>
          </div>
          <div className="progress" role="meter" aria-label="Estimated browser storage"
            aria-valuenow={device.usage} aria-valuemax={device.quota} aria-valuemin={0}
            aria-valuetext={bytes(device.usage) + ' of ' + bytes(device.quota)}>
            <i style={{ width: Math.min(100, 100 * device.usage / device.quota) + '%' }} />
          </div>
          <p>Estimated for this site on this device. This includes local caches and is separate from account storage.</p>
        </>
      ) : <p>{loading ? <Placeholder label="Checking…" lines={2} /> : 'This browser did not provide a storage estimate.'}</p>}
    </section>
  )
}

function SyncPanel({ cloud }: { cloud: Sync }) {
  const { status, lastSync, lastFailure, pending, queueSaved } = cloud
  return (
    <section className="panel monitorCard">
      <div className="row spread">
        <h2><Cloud /> Synchronisation</h2>
        <button className="link" disabled={status === 'Syncing'} onClick={cloud.refresh}>
          {status === 'Syncing' ? <BusyMark /> : <RefreshCw />} Sync now
        </button>
      </div>
      <div className={'monitorState' + (status === 'Retry sync' ? ' problem' : '')} role="status">
        {status === 'Retry sync' ? 'Sync failed' : status}
      </div>
      <dl>
        <div><dt>Pending changes</dt><dd><Count value={pending} /></dd></div>
        <div><dt>Last successful sync</dt><dd>{lastSync ? time(lastSync) : 'None this session'}</dd></div>
        {lastFailure && <div><dt>Last failed attempt</dt><dd>{time(lastFailure)}</dd></div>}
      </dl>
      {!queueSaved && (
        <p className="problem">{pending
          ? 'The browser couldn’t save the local queue. Keep this tab open until changes sync.'
          : 'Local queue storage is unavailable. Future changes may only be kept in this tab until they sync.'}</p>
      )}
      {status === 'Retry sync' && <p>Check your connection and try syncing again.</p>}
    </section>
  )
}

const verifiedMessage = 'The selected file matches the last backup created here.'
function BackupPanel({ owner, cloud }: { owner: string; cloud: Sync }) {
  const key = 'noxi-backup-v1:' + owner
  const [receipt, setReceipt] = useState(() => lastExport(key))
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [storageFailed, setStorageFailed] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  const settings = accountDisplay(cloud.db)
  const available = cloud.ready && cloud.status === 'Synced' && !cloud.pending
  function save(next: BackupReceipt) {
    setReceipt(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setStorageFailed(false)
    } catch {
      setStorageFailed(true)
    }
  }
  async function download() {
    if (!available || busy) return
    const controller = new AbortController()
    task.current = controller
    setNotice('')
    setBusy('Preparing…')
    try {
      const result = await prepareBackup(cloud.db, cloud.revision, settings, (done, total) => {
        setBusy('Preparing ' + done + ' of ' + total + ' texts…')
      }, controller.signal)
      const link = document.createElement('a')
      const url = URL.createObjectURL(result.file)
      link.href = url
      link.download = result.receipt.name
      document.body.appendChild(link)
      try {
        link.click()
      } finally {
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 60000)
      }
      save(result.receipt)
      setNotice('Check your downloads, then verify the saved file here.')
    } catch {
      if (!controller.signal.aborted) setNotice('Couldn’t create a complete backup. Check your connection and try again.')
    } finally {
      if (!controller.signal.aborted) setBusy('')
    }
  }
  async function verify(file: File) {
    if (!receipt || busy) return
    setBusy('Verifying…')
    setNotice('')
    try {
      if (await matchesExport(file, receipt)) {
        save({ ...receipt, verified: Date.now() })
        setNotice(verifiedMessage)
      } else {
        setNotice('This file does not match the latest export. Check the filename and try again.')
      }
    } catch {
      setNotice('Unable to read this file. Select the downloaded JSON file and try again.')
    } finally {
      setBusy('')
    }
  }
  return (
    <section className="panel monitorCard">
      <h2><ShieldCheck /> Manual backup</h2>
      <div className="monitorState">{backupStatus(receipt, settings, cloud)}</div>
      {receipt && (
        <dl>
          <div><dt>Last export</dt><dd>{time(receipt.created)}</dd></div>
          <div><dt>File</dt><dd>{receipt.name} · {bytes(receipt.size)}</dd></div>
          <div><dt>Verified</dt><dd>{receipt.verified ? time(receipt.verified) : 'Awaiting file check'}</dd></div>
        </dl>
      )}
      <p>Download your extracted texts, covers, vocabulary, notes, progress and settings in one JSON file. Keep it private. There’s no automatic backup or in-app restore.</p>
      <div className="monitorActions">
        <button className="primary" onClick={download} disabled={!available || !!busy}>
          <Download /> Download backup
        </button>
        {receipt && (
          <button className="outline" onClick={() => picker.current?.click()} disabled={!!busy}>
            <FileCheck /> Verify file
          </button>
        )}
        <input
          ref={picker}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void verify(file)
          }}
        />
      </div>
      {!available && <small>Finish syncing to export your latest data.</small>}
      <small>This browser remembers the last export. Verification checks the file locally without uploading it.</small>
      {storageFailed && <p className="problem">This browser couldn’t keep the export record for next time.</p>}
      <div role="status">
        {busy && <BusyMark />}
        {!busy && receipt?.verified && notice === verifiedMessage ? <SuccessMark /> : null}
        {busy || notice}
      </div>
    </section>
  )
}

export function HealthDashboard({ owner, cloud }: { owner: string; cloud: Sync }) {
  return (
    <div className="monitor">
      <h1>Data health</h1>
      <div className="monitorGrid">
        <StoragePanel />
        <div className="monitorColumn">
          <SyncPanel cloud={cloud} />
          <BackupPanel key={owner} owner={owner} cloud={cloud} />
        </div>
      </div>
    </div>
  )
}

export function UsageDashboard({ cloud }: { cloud: Sync }) {
  const [period, choose] = useState<1 | 7 | 30>(7)
  const { total, updated, days } = usageFor(cloud.db, period)
  const peak = Math.max(1, ...days.map(({ row }) => row?.requests || 0))
  const problems = total.failed + total.limited
  const metrics = [
    ['MyMemory requests', total.requests],
    ['Characters sent', total.characters],
    ['Account cache hits', total.cached],
    ['Failed or limited', problems],
  ] as const
  return (
    <div className="monitor">
      <div className="row spread monitorHeading">
        <h1>API usage</h1>
        <button className="outline" disabled={cloud.status === 'Syncing'} onClick={cloud.refresh}>
          {cloud.status === 'Syncing' ? <BusyMark /> : <RefreshCw />} Refresh
        </button>
      </div>
      <div className="tabs monitorRange" role="group" aria-label="Reporting period">
        {([1, 7, 30] as const).map((count) => (
          <button key={count} aria-pressed={period === count} className={period === count ? 'active' : ''} onClick={() => choose(count)}>
            {count === 1 ? 'Today' : count + ' days'}
          </button>
        ))}
      </div>
      {cloud.ready ? (
        <>
          <div className="monitorMetrics">
            {metrics.map(([label, amount]) => (
              <div className="panel" key={label}>
                <span>{label}</span>
                <strong className="monitorNumber"><Count value={amount} enter /></strong>
              </div>
            ))}
          </div>
          <div className="monitorGrid">
            <section className="monitorCard panel">
              <h2><Activity /> Daily requests</h2>
              <p>UTC dates, newest first. Tracking starts with this update.</p>
              {updated ? (
                <ul className="monitorDays">
                  {days.map(({ date, row }) => (
                    <li key={date}>
                      <time dateTime={date}>{date}</time>
                      <span aria-hidden="true"><i style={{ width: ((row?.requests || 0) * 100 / peak) + '%' }} /></span>
                      <b><Count value={row?.requests || 0} /></b>
                    </li>
                  ))}
                </ul>
              ) : <p>No translation activity recorded for this period.</p>}
              {updated > 0 && <small>Last recorded activity {time(updated)} local time</small>}
            </section>
            <section className="monitorCard panel">
              <h2><Languages /> MyMemory</h2>
              <dl>
                <div><dt>Romanian to English</dt><dd><Count value={total.requests - total.reverse} /></dd></div>
                <div><dt>English to Romanian</dt><dd><Count value={total.reverse} /></dd></div>
                <div><dt>Successful</dt><dd><Count value={total.requests - problems} /></dd></div>
                <div><dt>Failed</dt><dd><Count value={total.failed} /></dd></div>
                <div><dt>Rate limited</dt><dd><Count value={total.limited} /></dd></div>
                <div><dt>Browser retries</dt><dd><Count value={total.browser} /></dd></div>
              </dl>
              <p>Each provider attempt counts, including retries and separate parts of long texts. Local lookups and cache hits use no provider requests.</p>
              <p>Account cache hits count answers reused by the server. Answers reused in this browser stay off the chart.</p>
              <h3>AI and billing</h3>
              <p>No AI service or paid API key is configured. Noxi has no access to provider balances or invoices.</p>
              <small>These are recorded attempts. Offline reporting or storage failures can leave gaps. Usage records contain counts and times only.</small>
            </section>
          </div>
        </>
      ) : <LoadingPage>Waiting for account usage to sync…</LoadingPage>}
    </div>
  )
}
