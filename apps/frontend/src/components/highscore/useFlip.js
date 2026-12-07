import { useLayoutEffect, useRef } from 'react';

/**
 * Sanftes Umsortieren (FLIP) einer Rangliste: Kinder mit data-flip="<id>" gleiten von ihrem alten an den neuen
 * Platz, statt umzuspringen. ids = aktuelle Reihenfolge. Die alte Position ist der Platz (Index), den die Zeile
 * vorher hatte, gemessen im aktuellen Layout – egal, ob sich zwischendurch Größe oder Zielbox geändert haben.
 * Plätze, die es nach dem Update nicht mehr gibt (Liste kürzer, z. B. nach einem Storno), kommen aus der
 * Messung des letzten Durchlaufs. Wirklich neue Einträge blenden ein.
 * Läuft noch eine Bewegung (zwei Käufe kurz hintereinander), wird sie zuerst abgebrochen, damit die Messung
 * stimmt und kein alter Timer die neue Bewegung beendet.
 * Skalierung des Vorfahren (TvStage: transform scale) wird herausgerechnet. prefers-reduced-motion: nichts.
 */
const MS = 700;

const reset = (el, pending) => {
  const p = pending.get(el);
  if (p) {
    cancelAnimationFrame(p.raf);
    clearTimeout(p.timer);
    pending.delete(el);
  }
  el.style.transition = '';
  el.style.transform = '';
  el.style.opacity = '';
  el.style.zIndex = '';
};

export default function useFlip(containerRef, ids) {
  const prevIds = useRef(null);
  const prevSlots = useRef([]);
  const pending = useRef(new Map());
  const key = ids.join('|');

  useLayoutEffect(() => {
    const box = containerRef.current;
    const before = prevIds.current;
    prevIds.current = key ? key.split('|') : [];
    if (!box) return;
    const nodes = [...box.querySelectorAll(':scope > [data-flip]')];
    nodes.forEach((el) => reset(el, pending.current));
    const slots = nodes.map((el) => el.getBoundingClientRect());
    const oldSlots = prevSlots.current;
    prevSlots.current = slots;
    if (!before || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    nodes.forEach((el, i) => {
      const oldIndex = before.indexOf(el.dataset.flip);
      if (oldIndex === i) return;
      const r = slots[i];
      const scale = el.offsetWidth ? r.width / el.offsetWidth : 1;
      const from = oldIndex < 0 ? null : (slots[oldIndex] || oldSlots[oldIndex] || null);
      el.style.transition = 'none';
      if (from) {
        el.style.transform = `translate(${(from.left - r.left) / scale}px, ${(from.top - r.top) / scale}px)`;
        el.style.zIndex = '1';
      } else {
        el.style.opacity = '0';
        el.style.transform = `translateY(${-r.height / scale}px)`;
      }
      // zwei Frames später: an den neuen Platz gleiten
      const raf = requestAnimationFrame(() => {
        const raf2 = requestAnimationFrame(() => {
          el.style.transition = `transform ${MS}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ${MS}ms ease-out`;
          el.style.transform = '';
          el.style.opacity = '';
          const timer = setTimeout(() => {
            el.style.zIndex = '';
            el.style.transition = '';
            pending.current.delete(el);
          }, MS + 50);
          pending.current.set(el, { raf: raf2, timer });
        });
        pending.current.set(el, { raf: raf2, timer: null });
      });
      pending.current.set(el, { raf, timer: null });
    });
  }, [containerRef, key]);
}
