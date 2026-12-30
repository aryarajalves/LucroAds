import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";

import { useDragScroll } from "../hooks/useDragScroll";

function DragScrollHarness() {
  const { containerRef, isGrabbing, onMouseDown } = useDragScroll<HTMLDivElement>();
  return (
    <div
      ref={containerRef}
      data-testid="scroll-box"
      data-grabbing={String(isGrabbing)}
      onMouseDown={onMouseDown}
    >
      <table>
        <thead>
          <tr>
            <th draggable>Coluna 1</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td data-testid="cell">Valor 1</td>
            <td>
              <button type="button">Ação</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

describe("useDragScroll", () => {
  it("ativa mãozinha grabbing e desloca scrollLeft ao arrastar com botão esquerdo", () => {
    render(<DragScrollHarness />);
    const box = screen.getByTestId("scroll-box");
    box.scrollLeft = 100;

    fireEvent.mouseDown(screen.getByTestId("cell"), { button: 0, clientX: 300 });
    expect(box).toHaveAttribute("data-grabbing", "true");

    fireEvent.mouseMove(window, { clientX: 220 });
    expect(box.scrollLeft).toBe(180);

    fireEvent.mouseUp(window);
    expect(box).toHaveAttribute("data-grabbing", "false");
  });

  it("ignora botão direito do mouse", () => {
    render(<DragScrollHarness />);
    const box = screen.getByTestId("scroll-box");

    fireEvent.mouseDown(screen.getByTestId("cell"), { button: 2, clientX: 300 });
    expect(box).toHaveAttribute("data-grabbing", "false");
  });

  it("não ativa grab-scroll ao clicar em botões ou cabeçalhos draggable", () => {
    render(<DragScrollHarness />);
    const box = screen.getByTestId("scroll-box");

    fireEvent.mouseDown(screen.getByRole("button", { name: "Ação" }), { button: 0, clientX: 200 });
    expect(box).toHaveAttribute("data-grabbing", "false");

    fireEvent.mouseDown(screen.getByText("Coluna 1"), { button: 0, clientX: 200 });
    expect(box).toHaveAttribute("data-grabbing", "false");
  });
});
