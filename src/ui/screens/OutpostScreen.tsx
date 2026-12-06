/**
 * The Outpost: home between loops. Four tabs, switched from the bottom bar:
 *   Descend  — the next loop (Shift, scouted map, kit) or the loop in progress
 *   Echoes   — assign tasks, keep or release Echoes
 *   Works    — spend Shards on Outpost unlocks, follow Research
 *   Archive  — records and recovered lore
 */
import { useState } from 'react';
import { CONTENT } from '../../data';
import { BALANCE } from '../../data/balance';
import { NODE_INFO } from '../../data/nodeTypes';
import { canPushBack, researchComplete, researchCost, scoutInfo, traitOf, type OutpostAction, type SaveData, activeDeeds, deedStatus, requirementMet, testUnlockIds, activeLesson, giftDue, lentId, teachBlock, teachableCards } from '../../engine';
import { AwakeningPanel } from '../components/AwakeningPanel';
import { DailyCard } from '../components/DailyCard';

/** Loops closed before each Descend-tab panel appears, so a new player meets one thing at a time. */
const REVEAL = { awakening: 2, daily: 3, lesson: 2 };

/** A first-timer has Echoes but has never set one to work: point them at the Echoes tab. */
function echoesNeverWorked(save: SaveData): boolean {
  const o = save.outpost;
  return save.echoes.length > 0 && save.echoes.every((e) => !e.task) && o.shards === 0 && o.research.completed === 0 && o.research.progress === 0 && o.scouting === 0;
}
import { BackupPanel } from '../components/BackupPanel';
import { CardLibrary } from '../components/CardLibrary';
import { LoopHistory } from '../components/LoopHistory';
import { HintSlot } from '../hints';
import { EchoCard } from '../components/EchoCard';
import { DeckSheet } from '../components/DeckSheet';
import { hapticsSupported } from '../fx/haptics';
import { useScreenAtmosphere } from '../art';
import { NodeIcon } from '../components/NodeIcon';

type Tab = 'descend' | 'echoes' | 'works' | 'archive';

interface Props {
  save: SaveData;
  error?: string;
  notice?: string;
  outpost: (a: OutpostAction) => boolean;
  onSettings: (patch: Partial<SaveData['settings']>) => void;
  onEnterRun: () => void;
  onAbandon: () => void;
  backup: { lastBackupAt: number | null; exportCode: () => string; importCode: (code: string) => string | undefined; resetGame: () => void };
}

export function OutpostScreen({ save, error, notice, outpost, onSettings, onEnterRun, onAbandon, backup }: Props) {
  const [tab, setTab] = useState<Tab>(save.pendingEcho ? 'echoes' : 'descend');
  const [info, setInfo] = useState<string>();
  const shards = Math.floor(save.outpost.shards);
  useScreenAtmosphere('outpost');

  return (
    <div className="screen outpost">
      <header className="outpost-head">
        <h1>The Outpost</h1>
        <span className="shards" aria-label={`${shards} Shards`}>
          ◆ {shards}
        </span>
      </header>

      <section className="outpost-body">
        {notice && <p className="notice">{notice}</p>}
        <HintSlot
          candidates={[
            ['outpost-welcome', tab === 'descend' && save.meta.loops === 0 && !save.run],
            ['echoes', tab === 'echoes' && save.echoes.length > 0],
            ['lesson', tab === 'echoes' && save.echoes.length > 0 && save.meta.loops >= REVEAL.lesson],
            ['works', tab === 'works'],
            ['awakening', tab === 'descend' && !save.run && save.world.awakening.stage >= 1],
            ['sleeper-awake', tab === 'descend' && !save.run && save.world.awakening.stage >= 5],
            ['new-warden', tab === 'descend' && !save.run && save.outpost.unlocks.includes('stolen-hour') && save.outpost.classId === 'relic-breaker'],
            ['daily', tab === 'descend' && !save.run && save.meta.loops >= REVEAL.daily],
            ['backup', tab === 'descend' && save.meta.loops >= 3],
          ]}
        />
        {tab === 'descend' && <DescendTab save={save} outpost={outpost} onEnterRun={onEnterRun} onAbandon={onAbandon} />}
        {tab === 'echoes' && <EchoesTab save={save} outpost={outpost} onInspect={setInfo} />}
        {tab === 'works' && <WorksTab save={save} outpost={outpost} />}
        {tab === 'archive' && <ArchiveTab save={save} onSettings={onSettings} outpost={outpost} backup={backup} onRestored={() => setTab('descend')} />}
      </section>

      <p className="info-line">{error ?? info}</p>

      <nav className="tabbar">
        {(
          [
            ['descend', 'Descend'],
            ['echoes', `Echoes${save.pendingEcho || echoesNeverWorked(save) ? ' •' : ''}`],
            ['works', 'Works'],
            ['archive', 'Archive'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? 'active' : ''}
            onClick={() => {
              setTab(id);
              setInfo(undefined);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

// ───────────────────────────── Descend ─────────────────────────────

function DescendTab({ save, outpost, onEnterRun, onAbandon }: Omit<Props, 'error' | 'notice' | 'onSettings' | 'backup'>) {
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const run = save.run;

  if (run) {
    const shift = CONTENT.vaultShifts[run.vaultShiftId];
    return (
      <div className="panel center">
        <div className="title-rune small" aria-hidden>
          ᛟ
        </div>
        {run.phase === 'ended' ? (
          <>
            <p className="chamber-text">The loop has closed. Its Echo waits to be gathered.</p>
            <button className="primary-btn wide" onClick={onEnterRun}>
              See how the loop ended
            </button>
          </>
        ) : (
          <>
            <p className="chamber-text">
              You are still in the vault. {shift.name}. Corruption {run.corruption}.
            </p>
            <button className="primary-btn wide" onClick={onEnterRun}>
              Continue the loop
            </button>
            {confirmAbandon ? (
              <button className="ghost-btn wide danger" onClick={onAbandon}>
                Tap again to let this loop die
              </button>
            ) : (
              <button className="ghost-btn wide" onClick={() => setConfirmAbandon(true)}>
                Abandon the loop
              </button>
            )}
          </>
        )}
      </div>
    );
  }

  const next = save.nextLoop;
  const scout = scoutInfo(save, CONTENT);
  const shift = next ? CONTENT.vaultShifts[next.vaultShiftId] : undefined;
  const cls = CONTENT.classes[save.outpost.classId];
  const kits = cls.kits.filter((k) => !k.unlock || save.outpost.unlocks.includes(k.unlock));
  const I = BALANCE.idle;
  const scoutPct = Math.min(100, (scout.scouting / I.scoutMapHours) * 100);

  return (
    <div className="panel">
      {/* New things arrive one at a time (see FIRST_RUN in DESIGN.md): the Daily from loop 3. */}
      {save.meta.loops >= REVEAL.daily && <DailyCard save={save} onStart={() => outpost({ type: 'startDaily' }) && onEnterRun()} />}
      <h2 className="panel-title">The next loop</h2>
      <div className="next-shift">
        {scout.shiftKnown && shift ? (
          <>
            <strong>◈ {shift.name}</strong>
            <span>{shift.text}</span>
            {scout.bossEnemyId && <span className="scout-boss">At the bottom: {CONTENT.enemies[scout.bossEnemyId]?.name}.</span>}
          </>
        ) : (
          <>
            <strong>◈ The Shift is unknown</strong>
            <span>Send an Echo to Scout: {I.scoutShiftHours}h reveals the Shift, {I.scoutMapHours}h the way in.</span>
          </>
        )}
        <div className="scout-bar" aria-label="Scouting progress">
          <span style={{ width: `${scoutPct}%` }} />
          <i style={{ left: `${(I.scoutShiftHours / I.scoutMapHours) * 100}%` }} />
        </div>
      </div>

      {scout.rows.length > 0 && (
        <div className="scout-map" aria-label="Scouted map">
          {[...scout.rows].reverse().map((row, i) => (
            <div key={i} className="scout-row">
              {row.map((n) => (
                <span key={n.id} className="scout-node" style={{ ['--hue' as string]: NODE_INFO[n.type].hue }} title={NODE_INFO[n.type].name}>
                  <NodeIcon type={n.type} size={18} />
                </span>
              ))}
            </div>
          ))}
        </div>
      )}

      {save.outpost.unlocks.includes('shift-bell') && next && (
        <button className="ghost-btn wide" disabled={next.shiftRerolled} onClick={() => outpost({ type: 'ringBell' })}>
          {next.shiftRerolled ? 'The bell has rung for this loop' : 'Ring the Shift Bell (reroll the Shift)'}
        </button>
      )}

      {(save.meta.loops >= REVEAL.awakening || save.world.awakening.stage > 0) && (
        <>
          <h2 className="panel-title">The Awakening</h2>
          <AwakeningPanel save={save} onLull={() => outpost({ type: 'lull' })} />
        </>
      )}

      <h2 className="panel-title">Warden</h2>
      <div className="kit-picker">
        {Object.values(CONTENT.classes).map((c) => {
          const locked = !!c.unlock && !save.outpost.unlocks.includes(c.unlock);
          const unlockName = CONTENT.idle.unlocks.find((u) => u.id === c.unlock)?.name;
          // A deed-gated Warden shows its deed (and progress) until the deed is done.
          const deed = c.deed ? CONTENT.deeds?.[c.deed] : undefined;
          const deedNow = deed ? deedStatus(save, deed, CONTENT) : undefined;
          const lockedText =
            deed && deedNow && !deedNow.done
              ? `Locked. ${deed.title}: ${deed.hint} (${deedNow.progress}/${deedNow.goal})`
              : `Locked. Build ${unlockName} in Works.`;
          return (
            <button
              key={c.id}
              className={`kit warden ${save.outpost.classId === c.id ? 'active' : ''} ${locked ? 'locked' : ''}`}
              disabled={locked}
              onClick={() => outpost({ type: 'selectClass', classId: c.id })}
            >
              <strong>
                {c.name} · {c.maxHp} HP
              </strong>
              <span>{locked ? lockedText : c.summary}</span>
            </button>
          );
        })}
      </div>

      {kits.length > 1 && (
        <div className="kit-picker">
          {kits.map((k) => (
            <button
              key={k.id}
              className={`kit ${save.outpost.kitId === k.id ? 'active' : ''}`}
              onClick={() => outpost({ type: 'selectKit', kitId: k.id })}
            >
              <strong>{k.name}</strong>
              <span>{k.description}</span>
            </button>
          ))}
        </div>
      )}

      {(() => {
        const lesson = activeLesson(save, CONTENT);
        return lesson ? (
          <p className="record lesson-line">
            ✎ {lesson.echo.name.split(' ')[0]} teaches <strong>{CONTENT.cards[lesson.cardId].name}</strong>: this loop starts with it.
          </p>
        ) : null;
      })()}
      {giftDue(save) && <p className="record lesson-line">✦ The last one left you something. It waits at the start of this loop.</p>}

      {/* Pinned to the bottom of the scroll area, so the main action is always in reach. */}
      <div className="descend-dock">
        <button className="primary-btn wide descend" onClick={() => outpost({ type: 'startLoop' }) && onEnterRun()}>
          Descend
        </button>
      </div>
    </div>
  );
}

// ───────────────────────────── Echoes ─────────────────────────────

function EchoesTab({ save, outpost, onInspect }: { save: SaveData; outpost: Props['outpost']; onInspect: (t: string) => void }) {
  const pending = save.pendingEcho;
  const full = save.echoes.length >= BALANCE.echoes.slots;
  const researchDone = researchComplete(save, CONTENT);
  const emptySlots = BALANCE.echoes.slots - save.echoes.length;
  const lesson = activeLesson(save, CONTENT);
  // The Echo whose lesson picker is open.
  const [teachingId, setTeachingId] = useState<string>();
  const teacher = save.echoes.find((e) => e.id === teachingId);
  const teacherCards = teacher ? teachableCards(teacher, save.outpost.classId, CONTENT) : [];

  return (
    <div className="panel">
      {pending && (
        <div className="pending-echo">
          <p>
            <strong>A new Echo lingers: {pending.name}</strong> ({traitOf(pending, CONTENT).name}).{' '}
            {full ? 'Every slot is taken. Release one to keep it, or let it fade.' : ''}
          </p>
          <div className="row">
            {!full && (
              <button className="primary-btn" onClick={() => outpost({ type: 'keepPending' })}>
                Keep it
              </button>
            )}
            <button className="ghost-btn" onClick={() => outpost({ type: 'releasePending' })}>
              Let it fade
            </button>
          </div>
        </div>
      )}

      {save.echoes.map((echo) => (
        <EchoCard
          key={echo.id}
          echo={echo}
          researchDone={researchDone}
          onAssign={(task) => outpost({ type: 'assign', echoId: echo.id, task })}
          onRelease={() => outpost({ type: 'releaseEcho', echoId: echo.id })}
          onGive={canPushBack(save.world.awakening) && (save.meta.loops >= REVEAL.awakening || save.world.awakening.stage > 0) ? () => outpost({ type: 'giveEcho', echoId: echo.id }) : undefined}
          onReplace={pending && full ? () => outpost({ type: 'keepPending', replaceId: echo.id }) : undefined}
          onInspect={onInspect}
          teach={
            save.meta.loops >= REVEAL.lesson && !(pending && full)
              ? {
                  cards: teachableCards(echo, save.outpost.classId, CONTENT),
                  taught: lesson?.echo.id === echo.id ? lesson.cardId : undefined,
                  block: teachBlock(echo),
                  cost: BALANCE.lesson.stabilityCost,
                  wardenName: CONTENT.classes[save.outpost.classId].name,
                  onOpen: () => setTeachingId(echo.id),
                  onClear: () => outpost({ type: 'teach', echoId: echo.id, cardId: null }),
                }
              : undefined
          }
        />
      ))}

      {teacher && (
        <DeckSheet
          deck={teacherCards.map((id) => lentId(id, CONTENT))}
          title={`${teacher.name.split(' ')[0]} can teach one card`}
          onClose={() => setTeachingId(undefined)}
          pick={{
            label: 'Teach',
            onPick: (i) => {
              outpost({ type: 'teach', echoId: teacher.id, cardId: teacherCards[i] });
              setTeachingId(undefined);
            },
          }}
        />
      )}

      {Array.from({ length: emptySlots }, (_, i) => (
        <div key={i} className="echo-slot-empty">
          An empty slot. Every loop, won or lost, leaves an Echo behind.
        </div>
      ))}
    </div>
  );
}

// ───────────────────────────── Works ─────────────────────────────

function WorksTab({ save, outpost }: { save: SaveData; outpost: Props['outpost'] }) {
  const shards = Math.floor(save.outpost.shards);
  const r = save.outpost.research;
  const total = CONTENT.idle.research.length;
  const done = r.completed >= total;
  const cost = done ? 1 : researchCost(r.completed);

  return (
    <div className="panel">
      <h2 className="panel-title">Research</h2>
      <div className="research">
        <span>{done ? 'Everything the Echoes can learn is known.' : `Discovery ${r.completed + 1} of ${total}`}</span>
        {!done && (
          <div className="scout-bar">
            <span style={{ width: `${(r.progress / cost) * 100}%` }} />
          </div>
        )}
      </div>

      <h2 className="panel-title">Works</h2>
      {/* Works that need something else (a Warden's kits) stay hidden until it is built. */}
      {CONTENT.idle.unlocks.filter((u) => requirementMet(save, u.requires, CONTENT)).map((u) => {
        const owned = save.outpost.unlocks.includes(u.id);
        return (
          <div key={u.id} className={`work ${owned ? 'owned' : ''}`}>
            <div>
              <strong>{u.name}</strong>
              <span>{u.description}</span>
              <em>{u.flavor}</em>
            </div>
            <button className="primary-btn" disabled={owned || shards < u.cost} onClick={() => outpost({ type: 'buy', unlockId: u.id })}>
              {owned ? 'Built' : `◆ ${u.cost}`}
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Archive ─────────────────────────────

interface ArchiveProps {
  save: SaveData;
  onSettings: Props['onSettings'];
  outpost: Props['outpost'];
  backup: Props['backup'];
  onRestored: () => void;
}

type ArchiveView = 'history' | 'cards' | 'fragments' | 'settings';
const ARCHIVE_VIEWS: [ArchiveView, string][] = [
  ['history', 'History'],
  ['cards', 'Cards'],
  ['fragments', 'Fragments'],
  ['settings', 'Settings'],
];

function ArchiveTab(props: ArchiveProps) {
  const [view, setView] = useState<ArchiveView>('history');
  return (
    <div className="panel">
      <div className="segmented" role="tablist" aria-label="Archive">
        {ARCHIVE_VIEWS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      {view === 'history' && <LoopHistory save={props.save} />}
      {view === 'cards' && <CardLibrary save={props.save} />}
      {view === 'fragments' && <Fragments save={props.save} />}
      {view === 'settings' && <ArchiveSettings {...props} />}
    </div>
  );
}

function ArchiveSettings({ save, onSettings, outpost, backup, onRestored }: ArchiveProps) {
  const s = save.settings;
  // Test mode: hidden until the version line is tapped five times (or once it has been used).
  const [taps, setTaps] = useState(0);
  const showTest = taps >= 5 || Boolean(s.testMode);
  const locked = testUnlockIds(CONTENT).filter((id) => !save.outpost.unlocks.includes(id)).length;
  return (
    <>
      <h2 className="panel-title">Backup</h2>
      <BackupPanel lastBackupAt={backup.lastBackupAt} exportCode={backup.exportCode} importCode={backup.importCode} onRestored={onRestored} />

      <h2 className="panel-title">Settings</h2>
      <VolumeSetting label="Sound" value={s.sound ?? 0.65} onChange={(sound) => onSettings({ sound })} />
      <VolumeSetting label="Music" value={s.music ?? 0.35} onChange={(music) => onSettings({ music })} />
      <button className="ghost-btn wide setting" onClick={() => onSettings({ haptics: !s.haptics })}>
        <span>Haptics</span>
        <span>{hapticsSupported() ? (s.haptics ? 'On' : 'Off') : 'Not supported on this device'}</span>
      </button>
      <button className="ghost-btn wide setting" onClick={() => onSettings({ fast: !s.fast })}>
        <span>Speed</span>
        <span>{s.fast ? 'Fast' : 'Normal'}</span>
      </button>
      <button className="ghost-btn wide setting" onClick={() => onSettings({ hints: !s.hints })}>
        <span>Hints</span>
        <span>{s.hints ? 'On' : 'Off'}</span>
      </button>
      {s.hintsSeen.length > 0 && (
        <button className="ghost-btn wide setting" onClick={() => onSettings({ hints: true, hintsSeen: [] })}>
          <span>Show all hints again</span>
          <span>{s.hintsSeen.length} seen</span>
        </button>
      )}

      <StartOver onReset={() => {
        backup.resetGame();
        onRestored();
      }} />

      {showTest && (
        <div className="test-mode">
          <h2 className="panel-title">Test mode</h2>
          <p className="record">For trying things out. Unlocks every Warden and every kit for free, without their deeds. Nothing is taken away, and it can't be undone.</p>
          <button
            className="ghost-btn wide setting"
            disabled={locked === 0}
            onClick={() => {
              if (window.confirm('Unlock every Warden and kit for free? This is for testing and cannot be undone.')) outpost({ type: 'testUnlockWardens' });
            }}
          >
            <span>Unlock all Wardens and kits</span>
            <span>{locked === 0 ? 'All unlocked' : `${locked} locked`}</span>
          </button>
        </div>
      )}
      <button className="version-line" onClick={() => setTaps((t) => t + 1)} aria-label={`Version ${__APP_VERSION__}`}>
        Echoes of the Vault {__APP_VERSION__}
        {s.testMode ? ' · test unlocks used' : ''}
      </button>
    </>
  );
}

/**
 * Erase everything and play from the very start. Two separate taps (open, then
 * confirm), and a reminder to back up first, because it can't be undone here.
 */
function StartOver({ onReset }: { onReset: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className="ghost-btn wide setting" onClick={() => setOpen(true)}>
        <span>Start over</span>
        <span>Erase all progress</span>
      </button>
    );
  }
  return (
    <div className="start-over">
      <p className="record">
        This erases every loop, Echo, Shard, Warden, kit, deed and research, including test-mode unlocks. The vault starts again as on your first visit. Sound, music, haptics and speed are kept.
      </p>
      <p className="record warn">Copy a save code above first if you might want this progress back.</p>
      <div className="row">
        <button className="ghost-btn danger" onClick={onReset}>
          Erase and start over
        </button>
        <button className="ghost-btn" onClick={() => setOpen(false)}>
          Keep my progress
        </button>
      </div>
    </div>
  );
}

function Fragments({ save }: { save: SaveData }) {
  const deeds = activeDeeds(CONTENT);
  return (
    <>
      {deeds.length > 0 && (
        <div className="deeds">
          <h4>Deeds</h4>
          {deeds.map((d) => {
            const st = deedStatus(save, d, CONTENT);
            return (
              <p key={d.id} className={`deed ${st.done ? 'done' : ''}`}>
                <strong>{st.done ? '✓ ' : ''}{d.title}</strong> {st.done ? d.flavor : `${d.hint} (${st.progress}/${st.goal})`}
              </p>
            );
          })}
        </div>
      )}
      {save.outpost.lore.length === 0 && <p className="record">The vault has told you nothing. Yet.</p>}
      {save.outpost.lore.map((id) => {
        const l = CONTENT.idle.lore[id];
        return (
          <blockquote key={id} className="lore">
            <strong>{l.title}</strong>
            <p>{l.text}</p>
          </blockquote>
        );
      })}
    </>
  );
}

/** Four big steps instead of a slider: easier to hit with a thumb. */
const VOLUME_STEPS: [number, string][] = [
  [0, 'Off'],
  [0.35, 'Low'],
  [0.65, 'Mid'],
  [1, 'High'],
];

function VolumeSetting({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  // The nearest step is the active one (saves may hold any value).
  const active = VOLUME_STEPS.reduce((a, b) => (Math.abs(b[0] - value) < Math.abs(a[0] - value) ? b : a))[0];
  return (
    <div className="volume-setting">
      <span>{label}</span>
      <div className="segmented small" role="radiogroup" aria-label={label}>
        {VOLUME_STEPS.map(([v, name]) => (
          <button key={name} role="radio" aria-checked={active === v} className={active === v ? 'active' : ''} onClick={() => onChange(v)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
