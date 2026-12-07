import { useRef } from 'react';

/**
 * Hält den Stand VOR einem großen Ereignis fest, solange dessen Einblendung läuft (GoalOverlay, 6 s).
 * Ohne das liefen Aufleuchten und Gleiten der Ranglisten unter der Einblendung ab und wären nie zu sehen;
 * so übernehmen Ranglisten und Ziele den neuen Stand erst danach – sichtbar mit Aufleuchten und Gleiten.
 * Die Ereignisse selbst kommen weiter aus den Live-Daten (sonst gäbe es keine Einblendung).
 */
export default function useHeldData(data, overlay) {
  const hist = useRef({ prev: data, cur: data });
  if (hist.current.cur !== data) hist.current = { prev: hist.current.cur, cur: data };
  const held = useRef(null);
  if (!overlay) held.current = null;
  else if (!held.current) held.current = hist.current.prev; // Stand vor dem auslösenden Update
  return held.current || data;
}
