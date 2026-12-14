import React, { type ReactNode, type ReactElement } from "react";
import { describe, it, expect, vi } from "vitest";
import { ConfirmDialog } from "@/app/components/ui/ConfirmDialog";

vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useId: () => "dialog",
  useEffect: vi.fn(),
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [initial, vi.fn()],
}));

type Props = { children?: ReactNode; disabled?: boolean; onClick: () => Promise<void> };
function buttons(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(buttons);
  if (!React.isValidElement<Props>(node)) return [];
  return node.type === "button" ? [node] : buttons(node.props.children);
}
function render(onConfirm: () => Promise<void>, showReasonInput = false) {
  const onCancel = vi.fn();
  const element = ConfirmDialog({ open: true, title: "Konfirmasi", message: "Lanjutkan?",
    confirmLabel: "Ya", onConfirm, onCancel, showReasonInput })!;
  const [cancel, submit] = buttons(element.type(element.props));
  return { cancel, submit, onCancel };
}

describe("confirmation dialog", () => {
  it("blocks repeated clicks and cancellation during an outstanding save", async () => {
    let finish!: () => void;
    const save = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const { submit, cancel, onCancel } = render(save);
    const pending = submit.props.onClick();
    void submit.props.onClick();
    void cancel.props.onClick();
    expect(save).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    finish();
    await pending;
  });
  it("does not submit an empty mandatory reason", async () => {
    const save = vi.fn();
    const { submit } = render(save, true);
    expect(submit.props.disabled).toBe(true);
    await submit.props.onClick();
    expect(save).not.toHaveBeenCalled();
  });
  it("allows retry after a rejected action", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("failed")).mockResolvedValue(undefined);
    const { submit } = render(save);
    await submit.props.onClick();
    await submit.props.onClick();
    expect(save).toHaveBeenCalledTimes(2);
  });
});
