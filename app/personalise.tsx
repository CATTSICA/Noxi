'use client'
import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, RotateCcw } from 'lucide-react'
import { Dialog } from './noxi'
import type { Cloud } from './sync'
import { defaultWidgets, homeOrder, move, tabLabels, tabOrder, tabs, widgets } from './customise'

function Order<T extends string>({
  items,
  labels,
  change,
  hide,
}: {
  items: T[]
  labels: Record<T, string>
  change: (next: T[]) => void
  hide?: boolean
}) {
  const rows = [...items, ...(Object.keys(labels) as T[]).filter((key) => !items.includes(key))]
  return (
    <ol className="orderList">
      {rows.map((k, i) => {
        const shown = i < items.length
        return (
          <li key={k}>
            {hide ? (
              <label>
                <input
                  type="checkbox"
                  checked={shown}
                  disabled={shown && items.length === 1}
                  onChange={() => change(shown ? items.filter((v) => v !== k) : [...items, k])}
                />
                {labels[k]}
              </label>
            ) : (
              <span>
                <b>{i + 1}</b>
                {labels[k]}
              </span>
            )}
            {shown && (
              <>
                <button
                  className="icon"
                  aria-label={'Move ' + labels[k] + ' up'}
                  disabled={!i}
                  onClick={() => change(move(items, i, -1))}
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  className="icon"
                  aria-label={'Move ' + labels[k] + ' down'}
                  disabled={i === items.length - 1}
                  onClick={() => change(move(items, i, 1))}
                >
                  <ArrowDown size={18} />
                </button>
              </>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function Personalise({ cloud, close }: { cloud: Cloud; close(): void }) {
  const [start] = useState(() => ({
    home: homeOrder(cloud.db['prefs:home']),
    nav: tabOrder(cloud.db['prefs:tabs']),
  }))
  const [home, setHome] = useState(start.home)
  const [nav, setNav] = useState(start.nav)
  const [panel, setPanel] = useState('Home')
  return (
    <Dialog title="Customise Noxi" close={close}>
      <div className="tabs">
        {['Home', 'Tab order'].map((t) => (
          <button
            key={t}
            aria-pressed={t === panel}
            className={t === panel ? 'active' : ''}
            onClick={() => setPanel(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {panel === 'Home' ? (
        <>
          <p>Choose the sections on Home and move your favourites to the top. Keep at least one.</p>
          <Order items={home} labels={widgets} change={setHome} hide />
        </>
      ) : (
        <>
          <p>Move tabs up to place them further left in the navigation bar.</p>
          <Order items={nav} labels={tabLabels} change={setNav} />
        </>
      )}
      <div className="row spread">
        <button
          className="link"
          onClick={() => (panel === 'Home' ? setHome(defaultWidgets) : setNav([...tabs]))}
        >
          <RotateCcw size={16} /> Reset {panel === 'Home' ? 'Home' : 'tabs'}
        </button>
        <button
          className="primary"
          onClick={() => {
            if (home.join() !== start.home.join()) cloud.write('prefs:home', home)
            if (nav.join() !== start.nav.join()) cloud.write('prefs:tabs', nav)
            close()
          }}
        >
          <Check size={18} /> Save changes
        </button>
      </div>
    </Dialog>
  )
}
