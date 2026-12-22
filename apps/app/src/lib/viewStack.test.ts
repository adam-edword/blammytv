import { beforeEach, describe, expect, it, vi } from "vitest";

// useViewStack with React's hooks stood in by a few lines: this repo has no
// DOM test environment, and the bug is in what the refs hold, not in React.
const h = vi.hoisted(() => ({
  slots: [] as unknown[],
  idx: 0,
  effects: [] as (() => unknown)[],
}));
vi.mock("react", () => ({
  useState: (init: unknown) => {
    const i = h.idx++;
    if (!(i in h.slots)) h.slots[i] = typeof init === "function" ? (init as () => unknown)() : init;
    return [
      h.slots[i],
      (v: unknown) => {
        h.slots[i] = typeof v === "function" ? (v as (p: unknown) => unknown)(h.slots[i]) : v;
      },
    ];
  },
  useRef: (init: unknown) => {
    const i = h.idx++;
    if (!(i in h.slots)) h.slots[i] = { current: init };
    return h.slots[i];
  },
  useCallback: (f: unknown) => f,
  useLayoutEffect: (f: () => unknown) => void h.effects.push(f),
}));

import { useViewStack } from "./viewStack";

type Stack = ReturnType<typeof useViewStack<{ at: string }>>;
const render = (): Stack => {
  h.idx = 0;
  h.effects = [];
  // eslint-disable-next-line react-hooks/rules-of-hooks -- hooks are the stand-ins above
  return useViewStack<{ at: string }>({ at: "home" });
};
/** A scroller: assigning scrollTop sticks, as it does when the page is long enough. */
const scroller = (top = 0) => ({ scrollTop: top }) as unknown as HTMLDivElement;
const settle = () => h.effects.at(-1)?.();

beforeEach(() => {
  h.slots = [];
});

describe("useViewStack with the page unmounted", () => {
  it("navigates from where capture() left the page, so Back returns there", () => {
    // One-Click Play: the click captures the offset, a resolving screen takes
    // the scroller's place, and finding nothing to play opens the title page.
    const s = render();
    s.scrollRef.current = scroller(900);
    s.capture();
    s.scrollRef.current = null;
    s.navigate({ at: "title" });
    render();
    settle();
    const page = scroller(0);
    s.scrollRef.current = page;
    expect(s.goBack()).toBe(true);
    render();
    settle();
    expect(page.scrollTop).toBe(900);
  });

  it("spends the held offset there: the title page starts at the top", () => {
    const s = render();
    s.scrollRef.current = scroller(900);
    s.capture();
    s.scrollRef.current = null;
    s.navigate({ at: "title" });
    // The stage comes down and restore() runs, as StreamScreen's layout effect does.
    const title = scroller(40);
    s.scrollRef.current = title;
    s.restore();
    render();
    settle();
    expect(title.scrollTop).toBe(0);
  });
});
