import { useLayoutEffect, useRef } from 'react';

/**
 * Sanftes Umsortieren (FLIP) einer Rangliste: Kinder mit data-flip="<id>" gleiten von ihrem alten an den neuen
 * Platz, statt umzuspringen. ids = aktuelle Reihenfolge. Die alte Position ist der Platz (DOM-Index), den die
 * Zeile vorher hatte – gemessen im aktuellen Layout, deshalb egal, ob sich zwischendurch Größe oder Zielbox
 * geändert haben. Neu hinzugekommene Zeilen (z. B. vom Podium herunter oder neu in den Top 20) blenden ein.
 * Skalierung des Vorfahren (TvStage: transform scale) wird herausgerechnet. prefers-reduced-motion: nichts.
 */
const MS = 700;

export default function useFlip(containerRef, ids) {
  const prevIds = useRef(null);
  const key = ids.join('|');

  useLayoutEffect(() => {
    const box = containerRef.current;
    const before = prevIds.current;
    prevIds.current = key.split('|');
    if (!box || !before) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const nodes = [...box.querySelectorAll(':scope > [data-flip]')];
    const slots = nodes.map((el) => el.getBoundingClientRect());
    nodes.forEach((el, i) => {
      const oldIndex = before.indexOf(el.dataset.flip);
      if (oldIndex === i) return;
      const r = slots[i];
      const scale = el.offsetWidth ? r.width / el.offsetWidth : 1;
      el.style.transition = 'none';
      if (oldIndex >= 0 && slots[oldIndex]) {
        const o = slots[oldIndex];
        el.style.transform = `translate(${(o.left - r.left) / scale}px, ${(o.top - r.top) / scale}px)`;
        el.style.zIndex = '1';
      } else {
        el.style.opacity = '0';
        el.style.transform = `translateY(${-r.height / scale}px)`;
      }
      // zwei Frames später: an den neuen Platz gleiten
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.transition = `transform ${MS}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ${MS}ms ease-out`;
        el.style.transform = '';
        el.style.opacity = '';
        setTimeout(() => { el.style.zIndex = ''; el.style.transition = ''; }, MS + 50);
      }));
    });
  }, [containerRef, key]);
}
