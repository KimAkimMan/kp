import React, { type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Exercise the component's timer without a browser DOM.
const hooks = vi.hoisted(() => ({
  effects: [] as Array<() => void | (() => void)>,
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: () => [null, vi.fn()],
  useEffect: (effect: () => void | (() => void)) => { hooks.effects.push(effect); },
}));

import { PublicLandingHero } from "@/app/components/landing/PublicLandingHero";
import { HERO_STATIC_FALLBACKS } from "@/app/components/landing/PublicLandingHeroData";

type Props = {
  children?: ReactNode;
};
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}

let cleanup: void | (() => void);
beforeEach(() => {
  vi.useFakeTimers();
  hooks.effects = [];
  vi.stubGlobal("window", {
    setTimeout, clearTimeout,
    matchMedia: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function render(index = 0) {
  const select = vi.fn();
  const tree = PublicLandingHero({ heroIndex: index, setHeroIndex: select });
  cleanup = hooks.effects.at(-1)?.();
  return { tree, select };
}

describe("landing hero carousel", () => {
  it("requests only the active image before preparing the next slide", () => {
    const { tree } = render();
    const images = elements(tree).filter(element => element.type === "img");
    expect(images).toHaveLength(1);
    expect(images[0].props).toMatchObject({ fetchPriority: "high", src: HERO_STATIC_FALLBACKS[0].src });
    expect(elements(tree).filter(element => element.type === "source")).toHaveLength(2);
  });

  it("advances after five seconds and wraps from the last image", () => {
    const { select } = render(HERO_STATIC_FALLBACKS.length - 1);
    vi.advanceTimersByTime(4999);
    expect(select).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(select).toHaveBeenCalledWith(0);
  });

  it("renders without navigation or pause controls", () => {
    const { tree } = render();
    expect(elements(tree).filter((element) => element.type === "button")).toHaveLength(0);
  });

  it("cancels the timer when unmounted", () => {
    const { select } = render();
    cleanup?.();
    vi.advanceTimersByTime(5000);
    expect(select).not.toHaveBeenCalled();
  });

  it("respects the reduced motion preference", () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    });
    const { select } = render();
    vi.advanceTimersByTime(10000);
    expect(select).not.toHaveBeenCalled();
  });
});
