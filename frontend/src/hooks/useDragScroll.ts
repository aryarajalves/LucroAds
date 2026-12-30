import React, { useCallback, useEffect, useRef, useState } from "react";

const INTERACTIVE_SELECTOR = "button, a, input, select, textarea, thead, [draggable='true']";

/**
 * Permite rolar um container horizontalmente segurando o botão esquerdo do mouse
 * (efeito mãozinha grab / grabbing), sem interferir em botões ou cabeçalhos draggable.
 */
export function useDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const containerRef = useRef<T | null>(null);
  const [isGrabbing, setIsGrabbing] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const state = dragStateRef.current;
      const el = containerRef.current;
      if (!state.active || !el) return;
      const deltaX = e.clientX - state.startX;
      if (Math.abs(deltaX) > 3) {
        state.moved = true;
      }
      el.scrollLeft = state.startScrollLeft - deltaX;
    };

    const handleMouseUp = () => {
      if (!dragStateRef.current.active) return;
      dragStateRef.current.active = false;
      setIsGrabbing(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  const onMouseDown = useCallback((e: React.MouseEvent<T>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest(INTERACTIVE_SELECTOR)) return;

    const el = containerRef.current;
    if (!el) return;

    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsGrabbing(true);
  }, []);

  return { containerRef, isGrabbing, onMouseDown };
}
