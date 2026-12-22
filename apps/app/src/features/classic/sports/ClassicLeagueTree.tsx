import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { SPORTS } from "../../sports/leagues";
import { toggleLeague, type Follows } from "../../sports/follows";

/** How long an armed remove stays armed (FluentLeagues' ARM_MS). */
const ARM_MS = 4000;

/**
 * The Sports board's leagues as an Explorer tree (plan 035): Sports at the
 * root, a folder per sport, the leagues under it, +/- boxes and dotted lines.
 *
 * It makes the same selection the Default picker does. A league is picked or
 * not through `onPick`, several at a time, and the board narrows to them.
 * Explorer's rule for the folders: a click on a LABEL selects it (a sport is
 * all of its leagues, picked through the same `onPick`; Sports clears the
 * filter) and only the +/- box or a double-click on the label opens and
 * closes it. Sports holding a league you follow or have picked start open.
 *
 * A league row also has a star, to add it to Favorites or take it out, as
 * Fluent's list does: removing takes a second click, so a stray one does not
 * drop a league off the board. The star takes the tab stop its row has, so
 * Tab goes from a row to its star and then out of the tree.
 *
 * Arrow keys walk the visible rows, Right opens a folder (or steps into it),
 * Left closes it (or steps out), Enter and Space select. One row is in the
 * tab order at a time.
 */
export function ClassicLeagueTree({
  follows,
  onFollows,
  picked,
  onPick,
  onClearPicks,
}: {
  follows: Follows;
  onFollows: (next: Follows) => void;
  picked: string[];
  onPick: (path: string) => void;
  onClearPicks: () => void;
}) {
  const sports = useMemo(
    () => [...SPORTS].sort((a, b) => a.name.localeCompare(b.name)),
    [],
  );
  const [rootOpen, setRootOpen] = useState(true);
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        sports
          .filter((s) =>
            s.leagues.some(
              (l) => follows.leagues.includes(l.path) || picked.includes(l.path),
            ),
          )
          .map((s) => s.key),
      ),
  );
  // The one row in the tab order, by id. Starts on the root.
  const [here, setHere] = useState("root");
  const tree = useRef<HTMLUListElement>(null);
  /** The favorite waiting on its second click, and the timer that lets go. */
  const [arming, setArming] = useState<string | null>(null);
  const armTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(armTimer.current), []);
  const star = (path: string) => {
    window.clearTimeout(armTimer.current);
    if (follows.leagues.includes(path) && arming !== path) {
      setArming(path);
      armTimer.current = window.setTimeout(() => setArming(null), ARM_MS);
      return;
    }
    setArming(null);
    onFollows(toggleLeague(follows, path));
  };
  // Nothing followed and nothing picked is the whole board: the only time
  // the root is what is shown.
  const everything =
    picked.length === 0 &&
    follows.leagues.length === 0 &&
    follows.teams.length === 0 &&
    follows.conferences.length === 0;

  const toggle = (key: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const rows = () =>
    [...(tree.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])];
  const go = (el: HTMLElement | null | undefined) => {
    if (!el) return;
    setHere(el.dataset.id ?? "root");
    el.focus();
  };

  /** A sport is selected when every one of its leagues is picked. */
  const sportOn = (leagues: { path: string }[]) =>
    leagues.length > 0 && leagues.every((l) => picked.includes(l.path));
  /** Select a row: Sports clears the filter, a sport narrows to exactly its
   * leagues (clear, then pick each: the same `onPick` a league uses), a league
   * toggles as it always did. */
  const select = (id: string) => {
    if (id === "root") onClearPicks();
    else if (id.startsWith("s:")) {
      onClearPicks();
      sports.find((s) => s.key === id.slice(2))?.leagues.forEach((l) => onPick(l.path));
    } else onPick(id.slice(2));
  };
  /** Open or close a folder row. */
  const flip = (id: string) => {
    if (id === "root") setRootOpen((o) => !o);
    else toggle(id.slice(2));
  };

  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    // A row's own button (its star) keeps its keys.
    if ((e.target as HTMLElement).closest("button")) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    if (!el) return;
    const all = rows();
    const i = all.indexOf(el);
    const expanded = el.getAttribute("aria-expanded");
    switch (e.key) {
      case "ArrowDown":
        go(all[i + 1]);
        break;
      case "ArrowUp":
        go(all[i - 1]);
        break;
      case "Home":
        go(all[0]);
        break;
      case "End":
        go(all[all.length - 1]);
        break;
      case "ArrowRight":
        if (expanded === "false") flip(el.dataset.id ?? "");
        else if (expanded === "true") go(all[i + 1]);
        break;
      case "ArrowLeft":
        if (expanded === "true") flip(el.dataset.id ?? "");
        else go(el.parentElement?.closest<HTMLElement>('[role="treeitem"]'));
        break;
      case "Enter":
      case " ":
        select(el.dataset.id ?? "");
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const tab = (id: string) => (here === id ? 0 : -1);
  /** A row's click: take the tab stop, then do what Enter would. */
  const click = (e: { currentTarget: HTMLElement }, run: () => void) => {
    go(e.currentTarget.parentElement);
    run();
  };
  /** The +/- box: opens or closes without touching the selection. */
  const box = (id: string, on: boolean) => (
    <b
      className={"cl-tv__bx" + (on ? "" : " is-closed")}
      aria-hidden
      onClick={(e) => {
        e.stopPropagation();
        go(e.currentTarget.closest<HTMLElement>('[role="treeitem"]'));
        flip(id);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );

  return (
    <div className="cl-sports__tree">
      <div className="cl-sports__pt">Leagues</div>
      <div className="cl-sports__treebox">
        <ul
          className="cl-tv"
          role="tree"
          aria-label="Leagues"
          aria-multiselectable="true"
          ref={tree}
          onKeyDown={onKey}
        >
          <li
            role="treeitem"
            aria-expanded={rootOpen}
            aria-selected={everything}
            data-id="root"
            tabIndex={tab("root")}
          >
            <div
              className="cl-tv__n"
              onClick={(e) => click(e, () => select("root"))}
              onDoubleClick={() => flip("root")}
            >
              {box("root", rootOpen)}
              <i className={"cl-tv__fd" + (rootOpen ? " is-open" : "")} aria-hidden />
              <span className={"cl-tv__lb" + (everything ? " is-sel" : "")}>Sports</span>
            </div>
            {rootOpen && (
              <ul role="group">
                {sports.map((s) => {
                  const on = open.has(s.key);
                  const id = `s:${s.key}`;
                  const chosen = sportOn(s.leagues);
                  return (
                    <li
                      key={s.key}
                      role="treeitem"
                      aria-expanded={on}
                      aria-selected={chosen}
                      data-id={id}
                      tabIndex={tab(id)}
                    >
                      <div
                        className="cl-tv__n"
                        onClick={(e) => click(e, () => select(id))}
                        onDoubleClick={() => flip(id)}
                      >
                        {box(id, on)}
                        <i className={"cl-tv__fd" + (on ? " is-open" : "")} aria-hidden />
                        <span className={"cl-tv__lb" + (chosen ? " is-sel" : "")} title={s.name}>
                          {s.name}
                        </span>
                      </div>
                      {on && (
                        <ul role="group">
                          {s.leagues.map((l) => {
                            const lid = `l:${l.path}`;
                            const sel = picked.includes(l.path);
                            const followed = follows.leagues.includes(l.path);
                            const armed = arming === l.path;
                            return (
                              <li
                                key={l.path}
                                role="treeitem"
                                aria-selected={sel}
                                data-id={lid}
                                tabIndex={tab(lid)}
                              >
                                <div
                                  className="cl-tv__n cl-tv__n--leaf"
                                  data-hint={l.name}
                                  onClick={(e) => click(e, () => select(lid))}
                                >
                                  <i className="cl-tv__fd" aria-hidden />
                                  <span className={"cl-tv__lb" + (sel ? " is-sel" : "")}>{l.label}</span>
                                  <button
                                    type="button"
                                    className={"cl-tv__fav" + (followed ? " is-on" : "")}
                                    aria-pressed={followed}
                                    aria-label={
                                      armed
                                        ? `Click again to remove ${l.label} from favorites`
                                        : followed
                                          ? `Remove ${l.label} from favorites`
                                          : `Add ${l.label} to favorites`
                                    }
                                    tabIndex={tab(lid)}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      star(l.path);
                                    }}
                                    onDoubleClick={(e) => e.stopPropagation()}
                                  >
                                    {armed ? "Remove" : followed ? "★" : "☆"}
                                  </button>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        </ul>
      </div>
      {picked.length > 0 && (
        <button type="button" className="cl-sports__clear" onClick={onClearPicks}>
          Clear Filter ({picked.length})
        </button>
      )}
    </div>
  );
}
