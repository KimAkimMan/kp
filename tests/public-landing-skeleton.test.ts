import React, { type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { PublicLandingSkeleton } from "@/app/components/PublicLanding";

type Props = {
  children?: ReactNode;
  [key: string]: unknown;
};

function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<Props>(node)) return [];
  return [node, ...elements(node.props.children)];
}

describe("public landing loading layout", () => {
  it("renders reserved section skeletons instead of an unbounded spinner", () => {
    const tree = PublicLandingSkeleton();
    const rendered = elements(tree);
    const sections = rendered.filter((element) => element.type === "section");

    expect(tree.props["aria-busy"]).toBe("true");
    expect(sections).toHaveLength(5);
  });
});
