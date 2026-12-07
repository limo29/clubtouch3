import { useRef } from 'react';

/**
 * Hält den angezeigten Stand fest, solange ein großes Ereignis ansteht oder eingeblendet wird (holding aus
 * useClubscoreEvents, im selben Render wie die neuen Daten bekannt). Ohne das liefen Aufleuchten und Gleiten
 * unter der Einblendung ab; so übernehmen Ranglisten und Ziele den neuen Stand erst danach, sichtbar.
 * Die Ereignisse selbst kommen weiter aus den Live-Daten (sonst gäbe es keine Einblendung).
 *
 * → { data, released }: released ist true für den Stand, mit dem ein Festhalten endet. Er kann mehrere
 * Käufe auf einmal enthalten (alles während der Einblendung), useRankChanges/TeamBoard markieren dann alle.
 * Idempotent je Render (StrictMode rendert doppelt): alles hängt an der Identität der Daten.
 */
export default function useHeldData(data, holding) {
  const shown = useRef(data);     // zuletzt angezeigter Stand
  const frozen = useRef(null);    // festgehaltener Stand
  const releasedData = useRef(null);
  let out;
  if (holding) {
    if (!frozen.current) frozen.current = shown.current;
    out = frozen.current;
  } else {
    if (frozen.current) releasedData.current = data;
    frozen.current = null;
    out = data;
  }
  shown.current = out;
  return { data: out, released: out === releasedData.current };
}
