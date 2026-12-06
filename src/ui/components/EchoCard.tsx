import { useState } from 'react';
import { CONTENT } from '../../data';
import { giveValue, hoursLeft, restCap, traitOf, type Echo, type EchoTaskKind } from '../../engine';
import { formatHours } from '../format';

const TASKS: { kind: EchoTaskKind | null; label: string }[] = [
  { kind: null, label: 'Rest' },
  { kind: 'dig', label: 'Dig' },
  { kind: 'research', label: 'Research' },
  { kind: 'scout', label: 'Scout' },
];

interface Props {
  echo: Echo;
  researchDone: boolean;
  onAssign: (task: EchoTaskKind | null) => void;
  onRelease: () => void;
  onInspect: (text: string) => void;
  /** Shown when a pending Echo could take this slot. */
  onReplace?: () => void;
  /** Give this Echo to the Sleeper (shown while the Awakening has progress). */
  onGive?: () => void;
  /** An Echo's lesson: lend one card of its last deck to the next loop. */
  teach?: {
    /** Cards it could teach the chosen Warden. */
    cards: string[];
    /** The card it is set to teach, if any. */
    taught?: string;
    /** Why it can't teach right now. */
    block?: string;
    cost: number;
    wardenName: string;
    /** Open the picker (the Echoes tab owns it, so it draws above every card). */
    onOpen: () => void;
    onClear: () => void;
  };
}

export function EchoCard({ echo, researchDone, onAssign, onRelease, onInspect, onReplace, onGive, teach }: Props) {
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [confirmGive, setConfirmGive] = useState(false);
  const trait = traitOf(echo, CONTENT);
  const shift = CONTENT.vaultShifts[echo.origin.vaultShiftId]?.name ?? 'an unknown vault';
  const pct = Math.max(0, (echo.stability / echo.maxStability) * 100);
  const left = echo.task
    ? `${formatHours(hoursLeft(echo, echo.task.kind, CONTENT))} of work left`
    : echo.stability < restCap(echo)
      ? `Resting. Recovering, up to ${Math.round((restCap(echo) / echo.maxStability) * 100)}%.`
      : 'Resting. Not fading.';

  return (
    <article className={`echo-card ${echo.task ? `task-${echo.task.kind}` : ''}`}>
      <header className="echo-head">
        <div>
          <h3>{echo.name}</h3>
          <p className="echo-origin">
            {CONTENT.classes[echo.origin.classId]?.name ?? 'Warden'} · loop {echo.origin.loop} · {echo.origin.result === 'victory' ? 'escaped' : `fell at depth ${echo.origin.depth}`} · {shift}
          </p>
        </div>
        <button className="trait-chip" onClick={() => onInspect(`${trait.name}: ${trait.description}`)}>
          {trait.name}
        </button>
      </header>

      {echo.lastCall && (
        <p className="echo-called">
          Last loop: called {echo.lastCall.calls}×{echo.lastCall.falls ? `, fell ${echo.lastCall.falls === 1 ? 'once' : `${echo.lastCall.falls}×`}` : ''} · −{echo.lastCall.cost} stability
        </p>
      )}
      <div className="stability">
        <div className="stability-bar">
          <span style={{ width: `${pct}%` }} />
        </div>
        <span className="stability-text">{left}</span>
      </div>

      <div className="task-picker" role="radiogroup" aria-label="Task">
        {TASKS.map((t) => {
          const active = (echo.task?.kind ?? null) === t.kind;
          const disabled = t.kind === 'research' && researchDone;
          return (
            <button
              key={t.label}
              role="radio"
              aria-checked={active}
              className={active ? 'active' : ''}
              disabled={disabled}
              onClick={() => !active && onAssign(t.kind)}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {teach && (
        <div className="echo-lesson">
          {teach.taught ? (
            <>
              <span>
                Teaching <strong>{CONTENT.cards[teach.taught]?.name}</strong> to your next loop, as a fading memory (−{teach.cost} stability when it starts).
              </span>
              <span className="row">
                <button className="text-btn" onClick={teach.onOpen}>
                  Change
                </button>
                <button className="text-btn" onClick={teach.onClear}>
                  Clear
                </button>
              </span>
            </>
          ) : teach.block ? (
            <span>{teach.block}</span>
          ) : teach.cards.length === 0 ? (
            <span>Nothing in its deck can be taught to a {teach.wardenName}.</span>
          ) : (
            <button className="ghost-btn wide" onClick={teach.onOpen}>
              Teach a card (−{teach.cost} stability)
            </button>
          )}
        </div>
      )}
      <footer className="echo-foot">
        {onGive &&
          !onReplace &&
          !confirmRelease &&
          (confirmGive ? (
            <button className="ghost-btn danger" onClick={onGive}>
              Tap again: give {echo.name.split(' ')[0]} to the Sleeper
            </button>
          ) : (
            <button className="text-btn" onClick={() => setConfirmGive(true)}>
              Give to the Sleeper (−{giveValue(echo)})
            </button>
          ))}
        {confirmGive ? null : onReplace ? (
          <button className="ghost-btn danger" onClick={onReplace}>
            Release for the new Echo
          </button>
        ) : confirmRelease ? (
          <button className="ghost-btn danger" onClick={onRelease}>
            Tap again: let {echo.name.split(' ')[0]} rest forever
          </button>
        ) : (
          <button className="text-btn" onClick={() => setConfirmRelease(true)}>
            Release
          </button>
        )}
      </footer>
    </article>
  );
}
