import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  effects: [] as Array<() => void | (() => void)>,
  map: {
    setView: vi.fn().mockReturnThis(),
    attributionControl: { setPrefix: vi.fn() },
    invalidateSize: vi.fn(),
    remove: vi.fn(),
  },
  marker: vi.fn(),
  icon: vi.fn(),
  observe: vi.fn(),
  disconnect: vi.fn(),
  resize: undefined as (() => void) | undefined,
}));

vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useEffect: (effect: () => void | (() => void)) => mocks.effects.push(effect),
  useRef: (current: unknown) => ({ current }),
}));

vi.mock("leaflet", () => ({
  icon: mocks.icon,
  map: () => mocks.map,
  tileLayer: () => ({ addTo: vi.fn() }),
  marker: mocks.marker,
}));

import { LeafletMap } from "@/app/components/LeafletMap";

let cleanup: void | (() => void);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.effects = [];
  mocks.resize = undefined;
  mocks.icon.mockReturnValue({ officeIcon: true });
  mocks.marker.mockReturnValue({
    addTo: vi.fn().mockReturnThis(),
    bindPopup: vi.fn(),
  });
  vi.stubGlobal("window", {});
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { mocks.resize = callback; }
    observe = mocks.observe;
    disconnect = mocks.disconnect;
  });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
});

function mount() {
  const tree = LeafletMap({}) as React.ReactElement<{
    ref: { current: unknown };
  }>;
  const container = {};
  tree.props.ref.current = container;
  cleanup = mocks.effects[0]();
  return container;
}

describe("office location map", () => {
  it("shows only the office marker and centers the map on it", async () => {
    mount();
    await vi.dynamicImportSettled();
    expect(mocks.marker).toHaveBeenCalledTimes(1);
    expect(mocks.marker).toHaveBeenCalledWith([-6.974314, 108.523853], {
      icon: { officeIcon: true },
    });
    expect(mocks.icon).toHaveBeenCalledWith(expect.objectContaining({
      iconUrl: "/maps/leaflet/marker-icon.png",
    }));
    expect(mocks.map.setView).toHaveBeenCalledWith([-6.974314, 108.523853], 14);
  });

  it("refreshes map dimensions when its container resizes and cleans up", async () => {
    const container = mount();
    await vi.dynamicImportSettled();
    expect(mocks.observe).toHaveBeenCalledWith(container);
    mocks.resize?.();
    expect(mocks.map.invalidateSize).toHaveBeenCalledWith({ animate: false });
    cleanup?.();
    cleanup = undefined;
    expect(mocks.disconnect).toHaveBeenCalledTimes(1);
    expect(mocks.map.remove).toHaveBeenCalledTimes(1);
  });

  it("does not create a map if unmounted before Leaflet loads", async () => {
    mount();
    cleanup?.();
    cleanup = undefined;
    await vi.dynamicImportSettled();
    expect(mocks.marker).not.toHaveBeenCalled();
    expect(mocks.observe).not.toHaveBeenCalled();
  });
});
