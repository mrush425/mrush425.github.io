import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import LeagueData from '../../Interfaces/LeagueData';
import { Achievement } from '../../Interfaces/Achievement';
import trollData from '../../Data/trollData.json';
import { getMatchupAchievements } from '../../Helper Files/AchievementMatchups';
import { getLineupAchievements } from '../../Helper Files/AchievementLineups';
import { getCareerAchievements } from '../../Helper Files/AchievementCareer';
import { getBowlAchievements } from '../../Helper Files/AchievementBowls';
import { getTouchdownAchievements } from '../../Helper Files/AchievementTouchdowns';
import { getTransactionAchievements } from '../../Helper Files/AchievementTransactions';
import '../../Stylesheets/Troll Stylesheets/Achievements.css';

type AchievementsProps = { leagueData: LeagueData[] } & (
  | { userId: string; userName: string; leagueWide?: false }
  | { leagueWide: true; userId?: never; userName?: never }
);

type StatusFilter = 'all' | 'earned' | 'locked' | 'not-implemented' | 'unavailable';
type Status = 'earned' | 'locked' | 'not-implemented' | 'unavailable';

const DEFAULT_TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Platinum'];
const TIER_CLASSES = ['bronze', 'silver', 'gold', 'platinum', 'unlocked'];

const MISSING_DATA = 'Not calculated yet: this needs historical data the dashboard does not currently load.';

const planned = (id: string, name: string, emoji: string, category: string, description: string): Achievement => ({
  id: `planned-${id}`, name, emoji, category, description, tiers: [], events: [], notImplemented: true,
});

const PLANNED: Achievement[] = [
  planned('draft-steal', 'Draft Steal', '🕵️', 'Draft', 'Draft a late-round player who outperforms their pick.'),
  planned('rookie-sensation', 'Rookie Sensation', '🌟', 'Draft', 'Roster a rookie who becomes a star.'),
  planned('monday-night-miracle', 'Monday Night Miracle', '🌙', 'Matchups', 'Win a matchup on the final Monday night game.'),
];

const safe = (label: string, fn: () => Achievement[], errors: string[]): Achievement[] => {
  try {
    const result = fn();
    if (!Array.isArray(result)) throw new TypeError('expected an array but received ' + typeof result);
    return result;
  } catch (e) {
    console.error(label + ' failed', e);
    errors.push(label + ': ' + (e instanceof Error ? e.message : String(e)));
    return [];
  }
};

const highestTier = (a: Achievement): number =>
  a.events.reduce((max, e) => (e.tier > max ? e.tier : max), -1);

const tierLabel = (a: Achievement, tier: number): string =>
  a.tiers[tier]?.label || DEFAULT_TIER_NAMES[tier] || `Tier ${tier + 1}`;

const tierClass = (a: Achievement, tier: number): string => {
  const name = tierLabel(a, tier).trim().toLowerCase();
  return TIER_CLASSES.includes(name) ? name : 'extra';
};

const statusOf = (a: Achievement): Status =>
  a.notImplemented ? 'not-implemented' : a.unavailable ? 'unavailable' : a.events.length > 0 ? 'earned' : 'locked';

const mergeLeagueAchievements = (results: Array<{ userId: string; items: Achievement[] }>): Achievement[] => {
  const merged = new Map<string, Achievement>();
  results.forEach(({ userId, items }) => items.forEach((item) => {
    const existing = merged.get(item.id);
    const events = item.unavailable || item.notImplemented ? [] : item.events.map((event) => ({
      ...event,
      detailParts: [{ userId }, ': ', ...(event.detailParts || [event.detail])],
    }));
    if (!existing) {
      merged.set(item.id, { ...item, progress: undefined, events });
    } else {
      existing.events.push(...events);
      if (item.unavailable && !existing.unavailable) existing.unavailable = item.unavailable;
    }
  }));
  return Array.from(merged.values()).map((item) =>
    item.events.length > 0 ? { ...item, unavailable: undefined } : item
  );
};

const BadgeIcon: React.FC<{ a: Achievement }> = ({ a }) => {
  const [failed, setFailed] = useState(false);
  if (a.image && !failed) {
    return <img className="ach-icon-img" src={a.image} alt="" onError={() => setFailed(true)} />;
  }
  return <span className="ach-icon-emoji" aria-hidden="true">{a.emoji || '🏅'}</span>;
};

interface PopoverPos {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight?: number;
}

const POPOVER_WIDTH = 320;

const positionFor = (el: HTMLElement): PopoverPos => {
  const rect = el.getBoundingClientRect();
  const maxLeft = Math.max(8, window.innerWidth - POPOVER_WIDTH - 8);
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - POPOVER_WIDTH / 2), maxLeft);
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;
  return spaceBelow >= spaceAbove
    ? { left, top: rect.bottom - 2, maxHeight: Math.max(0, spaceBelow - 6) }
    : { left, bottom: window.innerHeight - rect.top - 2, maxHeight: Math.max(0, spaceAbove - 6) };
};

const ariaLabelFor = (a: Achievement, status: Status, top: number): string => {
  const state = status === 'earned' ? `earned, ${tierLabel(a, top)} tier` : status === 'not-implemented' ? 'not implemented' : status;
  return `${a.name}, ${state}`;
};
const Achievements: React.FC<AchievementsProps> = ({ userId, userName, leagueData, leagueWide }) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [category, setCategory] = useState('all');
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pos, setPos] = useState<PopoverPos>({ left: 8 });

  const activeId = pinnedId ?? previewId;

  const userIds = useMemo(() => {
    if (!leagueWide) return [userId];
    const ids = Array.from(new Set(leagueData.flatMap((league) =>
      (league.rosters || []).map((roster) => roster.owner_id).filter(Boolean)
    )));
    return ids.length ? ids : [''];
  }, [leagueData, leagueWide, userId]);

  const nicknames = useMemo(() => {
    const names = new Map<string, string>();
    [...leagueData].sort((a, b) => Number(a.season) - Number(b.season)).forEach((league) => {
      (league.users || []).forEach((user) => {
        const name = user.metadata?.team_name || user.display_name;
        if (user.user_id && name) names.set(user.user_id, name);
      });
    });
    trollData.forEach((troll) => {
      if (troll['Sleeper ID'] && troll.Nickname) names.set(troll['Sleeper ID'], troll.Nickname);
    });
    return names;
  }, [leagueData]);

  useEffect(() => {
    if (!activeId) return undefined;
    const close = () => { setPinnedId(null); setPreviewId(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('scroll', close);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [activeId]);

  const syncResult = useMemo(() => {
    const errs: string[] = [];
    const results = userIds.map((id) => {
      const label = (name: string) => leagueWide && id ? `${name} (${id})` : name;
      return { userId: id, items: [
        ...safe(label('Matchup achievements'), () => getMatchupAchievements(leagueData, id), errs),
        ...safe(label('Lineup achievements'), () => getLineupAchievements(leagueData, id), errs),
        ...safe(label('Career achievements'), () => getCareerAchievements(leagueData, id), errs),
        ...safe(label('Bowl achievements'), () => getBowlAchievements(leagueData, id), errs),
        ...safe(label('Transaction achievements'), () => getTransactionAchievements(leagueData, id), errs),
      ] };
    });
    return {
      computed: leagueWide ? mergeLeagueAchievements(results) : results[0].items,
      errs,
      unavailable: results.some((result) => result.items.some((item) => item.unavailable)),
    };
  }, [leagueData, leagueWide, userIds]);

  const [touchdowns, setTouchdowns] = useState<{ items: Achievement[]; loading: boolean; error?: string; unavailable?: boolean }>({
    items: [],
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    setTouchdowns({ items: [], loading: true });
    const fail = (e: unknown) => {
      console.error('Touchdown achievements failed', e);
      if (!cancelled) {
        setTouchdowns({ items: [], loading: false, error: e instanceof Error ? e.message : String(e) });
      }
    };
    try {
      Promise.all(userIds.map(async (id) => {
        const items = await getTouchdownAchievements(leagueData, id);
        if (!Array.isArray(items)) throw new TypeError('expected an array but received ' + typeof items);
        return { userId: id, items };
      })).then((results) => {
        if (cancelled) return;
        setTouchdowns({
          items: leagueWide ? mergeLeagueAchievements(results) : results[0].items,
          loading: false,
          unavailable: results.some((result) => result.items.some((item) => item.unavailable)),
        });
      }, fail);
    } catch (e) {
      fail(e);
    }
    return () => {
      cancelled = true;
    };
  }, [leagueData, leagueWide, userIds]);

  const errors = useMemo(
    () => (touchdowns.error ? [...syncResult.errs, `Touchdown achievements: ${touchdowns.error}`] : syncResult.errs),
    [syncResult, touchdowns.error]
  );

  const achievements = useMemo(() => {
    const computed = [...syncResult.computed, ...touchdowns.items];
    const ids = new Set(computed.map((x) => x.id));
    const names = new Set(computed.map((x) => x.name.toLowerCase()));
    const planned = PLANNED.filter((p) => !ids.has(p.id) && !names.has(p.name.toLowerCase()));
    return [...computed.filter((a) => !a.notImplemented), ...planned, ...computed.filter((a) => a.notImplemented)];
  }, [syncResult, touchdowns.items]);
  const categories = useMemo(() => Array.from(new Set(achievements.map((a) => a.category))).sort(), [achievements]);

  const available = achievements.filter((a) => !a.unavailable && !a.notImplemented);
  const earnedCount = available.filter((a) => a.events.length > 0).length;
  const maxPossibleTiers = available.reduce((s, a) => s + a.tiers.length, 0);
  const earnedTiers = available.reduce((s, a) => s + Math.min(highestTier(a) + 1, a.tiers.length), 0);
  const unimplementedCount = achievements.filter((a) => a.notImplemented).length;
  const unavailableCount = achievements.filter((a) => !a.notImplemented && a.unavailable).length;

  const visible = achievements.filter(
    (a) => (statusFilter === 'all' || statusOf(a) === statusFilter) && (category === 'all' || a.category === category)
  );

  const preview = (id: string, el: HTMLElement) => {
    if (pinnedId) return;
    setPos(positionFor(el));
    setPreviewId(id);
  };

  const unpreview = (id: string) => setPreviewId((cur) => (cur === id ? null : cur));

  const togglePinned = (id: string, el: HTMLElement) => {
    if (pinnedId === id) {
      setPinnedId(null);
      setPreviewId(null);
    } else {
      setPos(positionFor(el));
      setPinnedId(id);
    }
  };
  const filters: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'earned', label: 'Earned' },
    { key: 'locked', label: 'Locked' },
    { key: 'not-implemented', label: 'Not implemented' },
    ...(unavailableCount ? [{ key: 'unavailable' as const, label: 'Unavailable' }] : []),
  ];

  return (
    <div className="achievements-page">
      <h2 className="ach-title">{leagueWide ? 'League' : userName} Achievements</h2>
      {leagueWide && <p>An achievement or tier counts when any individual troll earns it.</p>}
      {leagueWide && userIds[0] === '' && <p role="status">No roster owners found in the loaded league history.</p>}
      {leagueWide && (syncResult.unavailable || touchdowns.unavailable) && (
        <p>Some individual achievement data is unavailable, so league progress may be incomplete.</p>
      )}
      {errors.length > 0 && (
        <div className="alert alert-danger" role="alert">
          Some achievements could not be calculated: {errors.join('; ')}. Totals below are incomplete.
        </div>
      )}
      {touchdowns.loading && (
        <p className="ach-loading" role="status">Loading touchdown achievements…</p>
      )}
      <p className="ach-summary" aria-live="polite">
        {earnedCount} of {available.length} available badges earned · {earnedTiers} of {maxPossibleTiers} tiers
        {unimplementedCount > 0 && ` · ${unimplementedCount} not implemented (not counted)`}
        {unavailableCount > 0 && ` · ${unavailableCount} unavailable (not counted)`}
      </p>
      <div className="ach-controls">
        <div className="ach-filter-group" role="group" aria-label="Filter by status">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`ach-filter-btn${statusFilter === f.key ? ' active' : ''}`}
              aria-pressed={statusFilter === f.key}
              onClick={() => setStatusFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="ach-category">
          <span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>

      {visible.length === 0 && <p className="ach-empty">No achievements match these filters.</p>}

      <div className="ach-grid">
        {visible.map((a) => {
          const status = statusOf(a);
          const top = highestTier(a);
          const isShown = activeId === a.id;
          const popId = `ach-popover-${a.id}`;
          const sortedEvents = [...a.events].sort((x, y) => y.tier - x.tier || x.year - y.year || (x.week ?? 0) - (y.week ?? 0));
          const popStyle = {
            '--pop-left': `${pos.left}px`,
            '--pop-top': pos.top !== undefined ? `${pos.top}px` : 'auto',
            '--pop-bottom': pos.bottom !== undefined ? `${pos.bottom}px` : 'auto',
            '--pop-max-height': pos.maxHeight !== undefined ? `${pos.maxHeight}px` : '60vh',
          } as React.CSSProperties;
          return (
            <div
              key={a.id}
              className={`ach-card ach-${status}${status === 'earned' ? ` ach-tier-${tierClass(a, top)}` : ''}`}
              onMouseEnter={(e) => preview(a.id, e.currentTarget)}
              onMouseLeave={() => unpreview(a.id)}
              onFocus={(e) => preview(a.id, e.currentTarget)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) unpreview(a.id);
              }}
            >
              <button
                type="button"
                className="ach-badge"
                aria-label={ariaLabelFor(a, status, top)}
                aria-expanded={pinnedId === a.id}
                aria-controls={isShown ? popId : undefined}
                onClick={(e) => togglePinned(a.id, e.currentTarget.parentElement as HTMLElement)}
              >
                <BadgeIcon a={a} />
                {(status === 'unavailable' || status === 'not-implemented') && <span className="ach-mark" aria-hidden="true">⛔</span>}
              </button>

              {isShown && (
                <div id={popId} className="ach-popover" role="group" aria-label={`${a.name} details`} style={popStyle}>
                  <div className="ach-pop-head">
                    <span className="ach-name">{a.name}</span>
                    <span className={`ach-status-pill ach-pill-${status}${status === 'earned' ? ` ach-tier-${tierClass(a, top)}` : ''}`}>
                      {status === 'earned' ? tierLabel(a, top) : status === 'locked' ? 'Locked' : status === 'not-implemented' ? 'Not implemented' : 'Unavailable'}
                    </span>
                  </div>
                  <div className="ach-category-label">{a.category}</div>
                  <p className="ach-desc">{a.description}</p>

                  {status === 'unavailable' && (
                    <p className="ach-unavailable-note"><strong>Unavailable:</strong> {a.unavailable || MISSING_DATA}</p>
                  )}
                  {status === 'not-implemented' && (
                    <p className="ach-unavailable-note">Not implemented yet.</p>
                  )}
                  {a.tiers.length > 0 && (
                    <ul className="ach-tier-list" aria-label={`${a.name} tiers`}>
                      {a.tiers.map((t, n) => {
                        const reached = n <= top && status === 'earned';
                        return (
                          <li key={n} className={`ach-tier-item ach-tier-${tierClass(a, n)}${reached ? ' reached' : ''}`}>
                            <strong>{tierLabel(a, n)}</strong>
                            <span className="ach-tier-state">{status === 'not-implemented' ? 'Not implemented' : status === 'unavailable' ? 'Unavailable' : reached ? 'Reached' : 'Not reached'}</span>
                            <span className="ach-tier-req">{t.requirement}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {status === 'not-implemented' ? null : status === 'unavailable' ? (
                    <p className="ach-no-events">No progress is shown because this badge cannot be calculated from loaded data.</p>
                  ) : a.progress !== undefined ? (
                    <p className="ach-no-events">{a.progress}</p>
                  ) : sortedEvents.length === 0 ? (
                    <p className="ach-no-events">No qualifying events yet.</p>
                  ) : (
                    <ul className="ach-events" aria-label={`${a.name} evidence`}>
                      {sortedEvents.map((e, i) => (
                        <li key={`${e.year}-${e.week ?? 'x'}-${e.tier}-${i}`}>
                          <span className={`ach-event-tier ach-tier-${tierClass(a, e.tier)}`}>{tierLabel(a, e.tier)}</span>
                          <span className="ach-event-when">{e.year}{e.week !== undefined ? ` · Week ${e.week}` : ''}</span>
                          <span className="ach-event-detail">
                            {e.detailParts ? e.detailParts.map((part, index) =>
                              typeof part === 'string' ? part : (
                                <Link key={index} to={`/troll/${encodeURIComponent(part.userId)}`}>
                                  {nicknames.get(part.userId) || 'Unknown troll'}
                                </Link>
                              )
                            ) : e.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Achievements;

