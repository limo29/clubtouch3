import React, { memo } from 'react';
import { Box, Stack, Typography, alpha, keyframes } from '@mui/material';
import GroupBadge from '../customers/GroupBadge';
import { displayName, scoreText } from './format';

// Wer gerade gekauft hat, sieht seine Zeile aufleuchten: grün (Akzent der Anzeigen; Gelb heißt dort Warnung),
// mit Kante links, klingt über FLASH_MS (6 s) aus. Liegt als eigene Ebene in der Zeile, damit die Zeile selbst
// nicht neu aufgebaut wird (sonst bricht das Gleiten beim Umsortieren ab).
export const flashAnim = keyframes`
  0% { opacity: 1; }
  60% { opacity: 0.7; }
  100% { opacity: 0; }
`;
// Liegt HINTER dem Inhalt (zIndex 0); die Zeile hebt ihren übrigen Inhalt mit FLASH_ABOVE_SX darüber,
// sonst tönt die grüne Fläche Name und Betrag mit ein.
export const FLASH_ABOVE_SX = { '& > :not(.hs-flash)': { position: 'relative', zIndex: 1 } };
export const flashLayerSx = {
  position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none', borderRadius: 'inherit',
  background: 'linear-gradient(90deg, rgba(0, 230, 118, 0.32) 0%, rgba(0, 230, 118, 0.10) 70%, rgba(0, 230, 118, 0.04) 100%)',
  boxShadow: 'inset 4px 0 0 #00e676',
  animation: `${flashAnim} 6s ease-out forwards`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none', opacity: 0.6 },
};

/** Rangpfeil ▲n / ▼n / NEU */
export function RankChange({ change, fontSize = '0.75rem' }) {
  if (!change) return null;
  if (change.isNew) {
    return (
      <Box component="span" aria-label="neu in der Wertung"
        sx={{ fontSize, fontWeight: 800, color: 'info.main', px: 0.5, borderRadius: 1, bgcolor: (t) => alpha(t.palette.info.main, 0.15) }}>
        NEU
      </Box>
    );
  }
  if (!change.dir || !change.n) return null;
  const up = change.dir > 0;
  return (
    <Box component="span" aria-label={up ? `${change.n} Plätze hoch` : `${change.n} Plätze runter`}
      sx={{ fontSize, fontWeight: 800, color: up ? 'success.main' : 'error.main', whiteSpace: 'nowrap' }}>
      {up ? '▲' : '▼'}{change.n}
    </Box>
  );
}

/** Kurzform für einzeilige Zeilen: der Vordermann steht direkt darüber. */
const shortGap = (gap) => gap.replace(/ bis Platz \d+$/, '').replace(/^Gleichstand mit Platz \d+$/, 'Gleichstand');

// TV: Die Zeilen teilen sich die freie Höhe (Board, 1fr). Damit mehr Platz auch besser lesbar wird statt nur
// leerer, wächst die Schrift mit der Zeile (Container-Einheiten): mit der Höhe (cqh) und der Breite (cqw),
// es zählt das Kleinere, damit Namen in schmalen Spalten (4:3) nicht abgeschnitten werden.
// Untergrenze = bisherige Größe, bei vollen 20 Plätzen und wenig Platz bleibt also alles wie gehabt.
const fit = (min, cqh, cqw, max) => `clamp(${min}, min(${cqh}cqh, ${cqw}cqw), ${max})`;
const LG = {
  name: fit('1.35rem', 50, 6.2, '1.8rem'),
  score: fit('1.4rem', 52, 6.4, '1.9rem'),
  small: fit('0.95rem', 32, 4, '1.15rem'),
  circle: fit('36px', 76, 9.5, '46px'),
  rank: fit('1.2rem', 40, 5, '1.5rem'),
};

/**
 * Zeile ab Platz 4. size: 'md' (intern) | 'lg' (TV). gap: Text „+3,50 € bis Platz 3“ oder null.
 * dense: einzeilig, Abstand klein hinter dem Namen (TV, damit alle 20 Plätze passen).
 */
function RankRow({ entry, mode, change, gap, size = 'md', dense = false }) {
  const lg = size === 'lg';
  return (
    <Box
      data-flip={entry.customerId}
      sx={{
        position: 'relative', isolation: 'isolate', ...FLASH_ABOVE_SX,
        display: 'flex', alignItems: 'center', gap: lg ? 1.5 : 1,
        px: lg ? 2 : 1, py: lg ? 0 : 0.5, minHeight: 0, height: lg || dense ? '100%' : 'auto',
        ...(lg && { containerType: 'size' }),
        borderBottom: '1px solid', borderColor: lg ? 'rgba(255,255,255,0.06)' : 'divider', borderRadius: 1,
      }}
    >
      {change?.flash && <Box key={change.flash} className="hs-flash" aria-hidden sx={flashLayerSx} />}
      <Box sx={{
        width: lg ? LG.circle : 28, height: lg ? LG.circle : 28, flexShrink: 0, borderRadius: '50%', bgcolor: 'action.hover',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontWeight: 800, fontSize: lg ? LG.rank : '0.85rem', color: 'text.secondary',
      }}>
        {entry.rank}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
          {entry.group && <GroupBadge group={entry.group} size={lg ? 26 : 18} />}
          <Typography noWrap sx={{ fontWeight: 600, fontSize: lg ? LG.name : '0.95rem', minWidth: 0 }}>
            {displayName(entry)}
          </Typography>
          <RankChange change={change} fontSize={lg ? LG.small : '0.72rem'} />
          {dense && gap && (
            <Typography noWrap title={gap} sx={{ fontSize: lg ? LG.small : '0.72rem', color: 'text.secondary', minWidth: 0, flexShrink: 1000, pl: 0.5 }}>
              {shortGap(gap)}
            </Typography>
          )}
        </Stack>
        {!dense && gap && (
          <Typography noWrap sx={{ fontSize: lg ? '0.95rem' : '0.72rem', color: 'text.secondary', lineHeight: 1.2 }}>
            {gap}
          </Typography>
        )}
      </Box>
      <Typography color="primary" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', fontSize: lg ? LG.score : '1rem', whiteSpace: 'nowrap' }}>
        {scoreText(mode, entry.score)}
      </Typography>
    </Box>
  );
}

export default memo(RankRow);
