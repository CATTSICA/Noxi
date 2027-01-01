import { RotateCcw } from 'lucide-react'
import { Dialog } from './noxi'
import {
  contrasts,
  defaultAppearance,
  fonts,
  readingStyle,
  scales,
  type ReadingDisplay,
  type Scale,
} from './reading-display'

type Props = {
  switches?: boolean
  display: ReadingDisplay
  change: (patch: Partial<ReadingDisplay>) => void
  close: () => void
}

export function ReadingSettings({ display, change, close, switches }: Props) {
  function slider(key: Scale) {
    const { label, min, max, step, unit } = scales[key]
    const value = display[key]
    const size = unit === 'px'
    const id = 'reading-' + key
    const name = key === 'size' ? 'text' : 'translation'
    return (
      <div className="readingSlider" key={key}>
        <label htmlFor={id} className="row spread">
          {label}
          <span aria-hidden="true">{value + unit}</span>
        </label>
        <div className="row">
          {size && (
            <button
              className="outline"
              aria-label={'Smaller ' + name}
              disabled={value <= min}
              onClick={() => change({ [key]: value - 1 })}
            >
              −
            </button>
          )}
          <input
            id={id}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-valuetext={value + (unit === 'px' ? ' pixels' : unit === '×' ? ' times' : ' em')}
            onChange={(e) => change({ [key]: Number(e.target.value) })}
          />
          {size && (
            <button
              className="outline"
              aria-label={'Larger ' + name}
              disabled={value >= max}
              onClick={() => change({ [key]: value + 1 })}
            >
              +
            </button>
          )}
        </div>
      </div>
    )
  }
  return (
    <Dialog title="Reading settings" close={close}>
      <div
        className="readingPreview"
        data-contrast={display.contrast}
        style={readingStyle(display)}
        role="region"
        aria-label="Reading and translation preview"
        tabIndex={0}
      >
        <div className="readingSample" lang="ro">
          <p>
            Citesc o{' '}
            <span className={display.inlineTranslations ? 'inlinePair' : undefined}>
              {display.inlineTranslations && (
                <span className="inlineMeaning" lang="en">
                  book
                </span>
              )}
              <span className={display.colors ? 'word l0' : undefined}>carte</span>
            </span>.
          </p>
          <p>Învăț în fiecare zi.</p>
        </div>
        <div className="answerSample">
          <strong lang="ro">carte</strong>
          <div>book</div>
        </div>
      </div>
      <div className="readingControls">
        <fieldset className="readingContrast flowChoice">
          <legend>Reading mode</legend>
          <div>
            {['Pages', 'Continuous scrolling'].map((name, i) => (
              <label key={name}>
                <input type="radio" name="reading-flow" checked={display.continuous === !!i}
                  onChange={() => change({ continuous: !!i })} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="readingChoices">
          <label>
            Font
            <select
              value={display.font}
              onChange={(e) => change({ font: e.target.value as ReadingDisplay['font'] })}
            >
              {Object.entries(fonts).map(([value, font]) => (
                <option key={value} value={value}>
                  {font.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Weight
            <select
              value={display.bold ? 'bold' : 'regular'}
              onChange={(e) => change({ bold: e.target.value === 'bold' })}
            >
              <option value="regular">Regular</option>
              <option value="bold">Bold</option>
            </select>
          </label>
        </div>
        <div className="readingSizes">
          {slider('size')}
          {slider('answerSize')}
        </div>
        <fieldset className="readingContrast">
          <legend>Contrast</legend>
          <div>
            {(Object.keys(contrasts) as ReadingDisplay['contrast'][]).map((tone) => (
              <label key={tone} data-contrast={tone}>
                <input
                  type="radio"
                  name="reading-contrast"
                  value={tone}
                  checked={display.contrast === tone}
                  onChange={() => change({ contrast: tone })}
                />
                <span>{contrasts[tone]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="readingSpacing">
          {slider('line')}
          {slider('paragraph')}
          {slider('letter')}
          {slider('word')}
        </div>
        <section className="readingAids">
          <h3>Reading aids</h3>
          <label className="row spread">
            Highlights
            <input
              type="checkbox" {...(switches ? { switch: '' } : {})}
              checked={display.colors}
              onChange={() => change({ colors: !display.colors })}
            />
          </label>
          <small className="newLegend">
            <i />
            Blue marks unrated words. Dotted lines mark phrases.
          </small>
          <label className="row spread">
            Recognise phrases
            <input
              type="checkbox" {...(switches ? { switch: '' } : {})}
              checked={display.phrases}
              onChange={() => change({ phrases: !display.phrases })}
            />
          </label>
          <small>Tap a phrase to see its meaning or switch to one word.</small>
          <label className="row spread">
            Online sentence lookup
            <input
              type="checkbox" {...(switches ? { switch: '' } : {})}
              checked={display.onlineContext}
              aria-describedby="sentence-privacy"
              onChange={() => change({ onlineContext: !display.onlineContext })}
            />
          </label>
          <small id="sentence-privacy">
            When needed, MyMemory receives the sentence around a word you tap. Turn this off to
            send just the word. Local context clues still work.
          </small>
          <label className="row spread">
            Inline translations
            <input
              type="checkbox" {...(switches ? { switch: '' } : {})}
              checked={display.inlineTranslations}
              aria-describedby="inline-help"
              onChange={() => change({ inlineTranslations: !display.inlineTranslations })}
            />
          </label>
          <small id="inline-help">
            Show a short English meaning above the selected word. In a recognised phrase,
            choose Word to see the individual meaning.
          </small>
        </section>
      </div>
      <small className="settingsSyncNote">Reading preferences sync across devices signed in to your Noxi account.</small>
      <div className="readingActions row spread">
        <button className="link" onClick={() => change(defaultAppearance)}>
          <RotateCcw size={16} /> Reset appearance
        </button>
        <button className="primary" onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  )
}
