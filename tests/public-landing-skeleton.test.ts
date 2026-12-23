import React, { type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { PublicLanding, PublicLandingSkeleton } from "@/app/components/PublicLanding";

const landing = vi.hoisted(() => ({
  landingYearFilter: "2025",
  setLandingYearFilter: vi.fn(),
  achievements: [
    { kategori: "Jalan", satuan: "m", periode: "2025", target: 100, realisasi: 100 },
  ],
}));
vi.mock("@/app/components/landing/usePublicLanding", () => ({ usePublicLanding: () => landing }));

type Props = {
  children?: ReactNode;
  [key: string]: unknown;
};

function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}

describe("public landing layout", () => {
  it("renders reserved section skeletons instead of an unbounded spinner", () => {
    const tree = PublicLandingSkeleton();
    const rendered = elements(tree);
    const sections = rendered.filter((element) => element.type === "section");

    expect(tree.props["aria-busy"]).toBe("true");
    expect(sections).toHaveLength(5);
  });

  it("passes the project year to achievements before the chart enters the viewport", async () => {
    const rendered = elements(await PublicLanding({ onOpenLogin: vi.fn(), onSelectProgram: vi.fn() }));
    const chart = rendered.find((element) => element.props.programs === landing.achievements);
    expect(chart?.props.yearFilter).toBe("2025");
    expect(chart?.props.onYearChange).toBe(landing.setLandingYearFilter);
  });
});
