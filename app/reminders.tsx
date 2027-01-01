'use client'
import { useEffect, useState } from 'react'
import { Bell, ChevronRight } from 'lucide-react'
import { enable, disable, prepareReminders, ReminderUnavailable, type Setup } from './reminder-client'
import { isTime, usualTime } from './reminder-time'
import { saveCalendar } from './reading-calendar'
import { impact, usePhone } from './haptics'
import { BusyMark } from './motion'
import type { Cloud } from './sync'

export function ReminderLink({ open, studied }: { open(): void; studied: boolean }) {
  return (
    <button className="dailyLink" onClick={open}>
      <Bell />
      <span>Streak reminders<small>{studied ? 'Today counts toward your streak' : 'Get a nudge on days you miss'}</small></span>
      <ChevronRight />
    </button>
  )
}

type Props = { owner: string; cloud: Cloud; available: boolean; installed: boolean; native: boolean; studied: boolean }

export function ReminderSettings({ owner, cloud, available, installed, native, studied }: Props) {
  const [setup, setSetup] = useState<Setup>()
  const [time, setTime] = useState(usualTime)
  const [busy, setBusy] = useState(false)
  const [message, say] = useState('')
  const [attempt, retry] = useState(0)
  const [blocked, setBlocked] = useState(false)
  const [checking, setChecking] = useState(false)
  const [support, setSupport] = useState('checking')
  const phone = usePhone()
  const haptics = cloud.db['prefs:haptics'] !== false
  useEffect(() => {
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (native || (apple && !installed)) { setSupport('install'); return }
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setSupport('unsupported')
      return
    }
    if (!available) { setSupport('waiting'); return }
    setSupport('supported')
    setBlocked(Notification.permission === 'denied')
    let active = true
    prepareReminders(owner).then(result => {
      if (!active) return
      setSetup(result)
      if (result.config) setTime(result.config.time)
    }).catch(error => {
      if (active) say(error instanceof ReminderUnavailable ? error.message : 'Couldn’t load reminder settings. Check your connection and try again.')
    })
    return () => { active = false }
  }, [owner, available, installed, native, attempt])
  async function check() {
    setChecking(true)
    say('')
    try {
      const current = await prepareReminders(owner)
      setSetup(current)
      if (setup?.config && !current.config) say('This subscription is no longer active. Enable reminders to reconnect.')
    } catch (error) {
      setSetup(previous => previous && { ...previous, active: false })
      say(error instanceof ReminderUnavailable ? error.message : 'Couldn’t check the server. Try again online.')
    }
    finally { setChecking(false) }
  }
  const config = setup?.config
  const on = !!config && !!setup?.subscription && !blocked
  async function save(turnOff: boolean) {
    if (!setup || busy) return
    setBusy(true)
    say('')
    try {
      const result = turnOff ? await disable(owner, setup) : await enable(owner, setup, time)
      setSetup(result)
      say(turnOff ? 'Reminders are off on this device.' : 'Reminder saved for this device.')
    } catch {
      const denied = Notification.permission === 'denied'
      setBlocked(denied)
      say(denied ? 'Notification permission is off.' : 'Couldn’t save. Check your connection and notification permission.')
    } finally { setBusy(false) }
  }
  return (
    <section className="reminderSettings">
      <div className="dailySummary"><Bell /><div>
        <strong>{studied ? 'Today’s study is complete' : 'Keep your streak going'}</strong>
        <p>Streak alerts depend on the server checking your progress. Reading, reviewing cards or earning XP counts as study.</p>
      </div></div>
      {!native && <>
        <label className="dailyTime">
          <span>Reminder time<small>{Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll('_', ' ')}</small></span>
          <input type="time" value={time} onChange={event => setTime(event.target.value)} disabled={busy} required />
        </label>
      </>}
      {native && <p>For a daily notification on this device, choose More → Daily reminder in the app.</p>}
      {!native && support === 'install' && <p>Open Noxi in Safari, tap Share and add it to your Home Screen. Open that icon to check whether streak alerts are available. Requires iOS or iPadOS 16.4 or later.</p>}
      {support === 'unsupported' && <p>This browser doesn’t support web notifications. Try the installed Home Screen app or a supported desktop browser.</p>}
      {support === 'waiting' && <p>Waiting for Noxi’s background service. Check the installation and reopen online if this continues.</p>}
      {support === 'supported' && !setup && !message && <p role="status"><BusyMark /> Checking this device…</p>}
      {support === 'supported' && setup && <>
        {!setup.active && <p className="dailyStatus">Noxi hasn’t seen a recent server check. Streak alerts are unavailable. You can still add a daily calendar reminder below.</p>}
        {blocked && <p>Allow notifications for Noxi in your device settings, then reopen this panel.</p>}
        {setup.active && config && !setup.subscription && !blocked && <p>The subscription expired. Enable reminders again to reconnect.</p>}
        {setup.active && on && config && <p className="dailyStatus">
          {config.failed ? 'Delivery failed at the last attempt. Check permission and save again.' :
            !config.checked ? 'Waiting for the first server check. Check again in a few minutes.' :
            Date.now() - config.checked > 15 * 60000 ? 'Server checks have stopped. Reminders may not arrive.' :
            'Server checks active · Saved for ' + config.time + ' in ' + config.zone.replaceAll('_', ' ')}
        </p>}
        <button className="link" disabled={busy || checking} onClick={check}>
          {checking ? 'Checking…' : 'Check server status'}
        </button>
        <div className="dailyActions">
          {setup.active && !blocked && <button className="primary" disabled={busy || checking || !isTime(time)} onClick={() => save(false)}>
            {busy && <BusyMark />}{on ? 'Save time' : 'Enable reminders'}
          </button>}
          {config && <button className="outline" disabled={busy || checking} onClick={() => save(true)}>Turn off</button>}
        </div>
        <p>Offline study counts after it syncs. If you travel, save the time again to use your new time zone.</p>
      </>}
      <div role="status">{message}</div>
      {!setup && message && <button className="link" onClick={() => { say(''); retry(n => n + 1) }}>Retry</button>}
      {!native && <>
        <h3>Daily calendar reminder</h3>
        <p>Import the file into your calendar and check that alerts are on. This repeats every day at the time above, even after you study. Edit or remove it in your calendar.</p>
        <button className="outline" disabled={!isTime(time)} onClick={() => saveCalendar(time)}>Download calendar file</button>
      </>}
      {phone.iphone && <>
        <label className="dailyTime">
          <span>Subtle haptics</span>
          <input type="checkbox" {...(phone.switches ? { switch: '' } : {})} checked={haptics}
            onChange={event => {
              const enabled = event.target.checked
              cloud.write('prefs:haptics', enabled)
              impact(enabled)
            }} />
        </label>
        <p>{native ? 'Feel a light tap when you save bookmarks, turn pages and rate words.' :
          phone.switches ? 'Uses iPhone switch feedback for bookmarks, word ratings and reading settings. The response depends on iOS and your device settings.' :
          'This browser has limited haptic support. The preference also applies to the native iPhone app.'}</p>
      </>}
    </section>
  )
}
