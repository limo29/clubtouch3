import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Clubscore-Meldungen aus dem Payload (events, neueste zuerst):
 * - dedupliziert über id; beim ersten Laden gilt alles als gesehen (kein Overlay für alte Meldungen)
 * - level 'big' → Overlay-Warteschlange, mindestens MIN_GAP_MS zwischen zwei Overlays, „Ziel erreicht“ zuerst
 * - alle Meldungen des laufenden Geschäftstags → Laufband (tickerEvents)
 * - holding: true ab dem Render, in dem ein neues großes Ereignis in den Daten auftaucht (im Render berechnet,
 *   damit die Ranglisten schon dort den Stand davor festhalten), bis zur ersten Einblendung danach und während
 *   einer Einblendung. Zwischen zwei Einblendungen (Mindestabstand) nicht – sonst stünde die Anzeige halbe Minuten still.
 */
const MIN_GAP_MS = 20000;
const PRIORITY = { GOAL_REACHED: 0, NEW_LEADER_YEAR: 1, NEW_LEADER_DAY: 2, TEAM_LEAD_DAY: 3 };
const prio = (e) => PRIORITY[e.kind] ?? 9;

export function useClubscoreEvents(events, { dayStart, enabled = true } = {}) {
  const seenRef = useRef(new Set());
  const initRef = useRef(false);
  const queueRef = useRef([]);
  const lastShownRef = useRef(0);
  const awaitingRef = useRef(false); // neues großes Ereignis da, aber noch keine Einblendung seitdem
  const [queueVersion, setQueueVersion] = useState(0);
  const [overlay, setOverlay] = useState(null);

  useEffect(() => {
    const list = Array.isArray(events) ? events : [];
    // vor dem ersten echten Laden (enabled=false) nichts tun, sonst gälte die leere Startliste als „gesehen“
    if (!enabled) return;
    if (!initRef.current) {
      list.forEach((e) => seenRef.current.add(e.id));
      initRef.current = true;
      return;
    }
    const fresh = list.filter((e) => e && e.id && !seenRef.current.has(e.id));
    if (!fresh.length) return;
    fresh.forEach((e) => seenRef.current.add(e.id));
    const big = fresh.filter((e) => e.level === 'big');
    if (!big.length) return;
    // älteste zuerst, bei gleicher Priorität chronologisch
    awaitingRef.current = true;
    queueRef.current = [...queueRef.current, ...big.reverse()]
      .sort((a, b) => prio(a) - prio(b) || new Date(a.at) - new Date(b.at));
    setQueueVersion((v) => v + 1);
  }, [events, enabled]);

  // nächstes Overlay starten, sobald keins läuft und der Mindestabstand eingehalten ist
  useEffect(() => {
    if (overlay || !queueRef.current.length) return undefined;
    const wait = Math.max(0, lastShownRef.current + MIN_GAP_MS - Date.now());
    const t = setTimeout(() => {
      const next = queueRef.current.shift();
      if (next) {
        lastShownRef.current = Date.now();
        awaitingRef.current = false;
        setOverlay(next);
      }
    }, wait);
    return () => clearTimeout(t);
  }, [overlay, queueVersion]);

  const dismissOverlay = useCallback(() => {
    setOverlay(null);
    setQueueVersion((v) => v + 1);
  }, []);

  const tickerEvents = useMemo(() => {
    const list = Array.isArray(events) ? events : [];
    const from = dayStart ? new Date(dayStart).getTime() : 0;
    return list.filter((e) => e && e.text && (!from || new Date(e.at).getTime() >= from));
  }, [events, dayStart]);

  const pendingBig = enabled && initRef.current && Array.isArray(events)
    && events.some((e) => e && e.id && e.level === 'big' && !seenRef.current.has(e.id));
  const holding = !!overlay || awaitingRef.current || pendingBig;

  return { overlay, dismissOverlay, tickerEvents, holding };
}

export default useClubscoreEvents;
