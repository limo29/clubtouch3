import React, { memo, useEffect, useRef, useState } from 'react';
import { Box, Card, Chip, Stack, Typography, alpha } from '@mui/material';
import GroupsIcon from '@mui/icons-material/Groups';
import GroupBadge from '../customers/GroupBadge';
import { scoreText } from './format';
import { num } from '../../utils/format';
import { DisplayHeading } from '../display/StageChrome';
import { FLASH_ABOVE_SX, flashLayerSx } from './RankRow';
import { FLASH_MS } from './useRankChanges';
import useFlip from './useFlip';

/**
 * Welche Teams haben gerade gekauft? Wie bei den Einzelzeilen nur, wenn sich genau eine Team-Summe ändert
 * (ein Kauf/Storno), außer allowBulk (Stand nach einer Einblendung: alle geänderten Teams). Sammeländerungen
 * und ein neuer Zeitraum setzen nur die Basis. → { ids: Set, at } für FLASH_MS ab `at`.
 */
function useTeamFlash(board, allowBulk) {
  const prev = useRef(null);
  const bulkRef = useRef(false);
  bulkRef.current = allowBulk;
  const [flash, setFlash] = useState(null);
  useEffect(() => {
    const entries = board?.entries || [];
    const before = prev.current;
    prev.current = { startDate: board?.startDate || null, totals: new Map(entries.map((t) => [t.groupId, num(t.total)])) };
    if (!before || before.startDate !== (board?.startDate || null)) return;
    const changed = entries.filter((t) => before.totals.get(t.groupId) !== num(t.total));
    if (changed.length === 1 || (changed.length > 1 && bulkRef.current)) {
      setFlash({ ids: new Set(changed.map((t) => t.groupId)), at: Date.now() });
    }
  }, [board]);
  // Ablauf unabhängig von weiteren Updates: endet sicher FLASH_MS nach dem Start
  useEffect(() => {
    if (!flash) return undefined;
    const t = setTimeout(() => setFlash(null), Math.max(0, flash.at + FLASH_MS - Date.now()));
    return () => clearTimeout(t);
  }, [flash]);
  return flash;
}

/** Kurzname für die Top-3-Zeile: „Rosa Tal“ → „Rosa T.“; Spitznamen (ein Wort) bleiben unverändert */
const shortName = (name) => {
  const parts = String(name || '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

/** Infozeile unter dem Balken: Beteiligung und die besten Mitglieder, z. B. „4 von 6 dabei · Rosa 29,70 € · Clara 27,20 €“ */
const teamInfo = (t, mode, topCount) => {
  const heads = num(t.heads);
  const members = t.memberCount ? `${heads} von ${t.memberCount} dabei` : `${heads} ${heads === 1 ? 'Kopf' : 'Köpfe'}`;
  const top = (t.topMembers || (t.topMember ? [t.topMember] : [])).slice(0, topCount);
  if (!top.length) return members;
  const names = top.map((m) => (m.score !== undefined && topCount > 1 ? `${shortName(m.name)} ${scoreText(mode, m.score)}` : m.name));
  return `${members} · ${topCount > 1 ? '' : 'Top: '}${names.join(' · ')}`;
};

/**
 * Team-Wertung: Balken je Gruppe in Gruppenfarbe, sortiert nach Summe, rechts Ø pro Kopf.
 * minimal=true (öffentliche Anzeige): ohne Rahmen und Symbol, Überschrift wie in Board.
 * TV (lg + fill): die Teams teilen sich die Höhe (bis zu einer Obergrenze je Team), damit auch viele Teams
 * ohne Abschneiden passen; die Infozeile zeigt Beteiligung und die Top 3. Ab 7 Teams kompakt ohne Infozeile.
 */
function TeamBoard({ title, subtitle, board, mode, size = 'md', fill = true, emptyText, minimal = false, allowBulk = false }) {
  const lg = size === 'lg';
  const entries = [...(board?.entries || [])].sort((a, b) => num(b.total) - num(a.total));
  const max = Math.max(1, ...entries.map((e) => num(e.total)));
  const share = lg && fill; // TV: Höhe teilen
  const compact = share && entries.length > 6;
  const flash = useTeamFlash(board, allowBulk);
  const listRef = useRef(null);
  useFlip(listRef, entries.map((t) => t.groupId)); // überholende Teams gleiten an ihren neuen Platz

  return (
    <Card variant="outlined" component="section" aria-label={title}
      sx={{ height: fill ? '100%' : 'auto', display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: 'background.paper', ...(minimal && { border: 'none' }) }}>
      <Box sx={{ p: lg ? 3 : { xs: 1.5, md: 2 }, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <Stack direction="row" alignItems="center" spacing={lg ? 2 : 1.5} sx={{ mb: lg ? 3 : 1.5, flexShrink: 0 }}>
          {!minimal && (
            <Box sx={{ p: lg ? 1.25 : 0.75, borderRadius: 2, bgcolor: (t) => alpha(t.palette.primary.main, 0.12), color: 'primary.main', display: 'flex' }}>
              <GroupsIcon fontSize={lg ? 'large' : 'medium'} />
            </Box>
          )}
          {minimal ? (
            <DisplayHeading title={title} subtitle={`${mode === 'AMOUNT' ? 'nach Umsatz' : 'nach Anzahl'} · rechts Ø pro Kopf${subtitle ? ` · ${subtitle}` : ''}`} lg={lg} />
          ) : (
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontWeight: 900, fontSize: lg ? '2.2rem' : '1.15rem', lineHeight: 1.15 }}>{title}</Typography>
              <Typography noWrap color="text.secondary" sx={{ fontSize: lg ? '1.15rem' : '0.78rem' }}>
                Teams · {mode === 'AMOUNT' ? 'nach Umsatz' : 'nach Anzahl'} · rechts Ø pro Kopf{subtitle ? ` · ${subtitle}` : ''}
              </Typography>
            </Box>
          )}
        </Stack>

        {entries.length === 0 ? (
          <Box sx={{ flex: 1, minHeight: fill ? 0 : 140, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', px: 2 }}>
            <Typography color="text.secondary" sx={{ fontSize: lg ? '1.8rem' : '1.05rem', fontWeight: 600 }}>
              {emptyText || 'Noch keine Team-Wertung – der erste Kauf eines Teams zählt!'}
            </Typography>
          </Box>
        ) : (
          <Stack ref={listRef} spacing={share ? 0 : lg ? 2.5 : 1.5} sx={{ flex: 1, minHeight: 0, overflowY: lg ? 'hidden' : 'auto', pr: lg ? 0 : 0.5 }} role="list">
            {entries.map((t, i) => {
              const color = t.color || '#1976d2';
              const pct = Math.max(4, (num(t.total) / max) * 100);
              const hasHeads = num(t.heads) > 0 && t.perHead !== null && t.perHead !== undefined;
              return (
                <Stack key={t.groupId} data-flip={t.groupId} direction="row" alignItems="center" spacing={lg ? 2 : 1.25} role="listitem"
                  sx={{
                    position: 'relative', isolation: 'isolate', borderRadius: 1, ...FLASH_ABOVE_SX,
                    ...(share && {
                      flex: '1 1 0', minHeight: 0, maxHeight: 150, overflow: 'hidden',
                      borderBottom: '1px solid rgba(255,255,255,0.06)', '&:last-of-type': { borderBottom: 'none' },
                    }),
                  }}
                  aria-label={`${t.name}: ${scoreText(mode, t.total)}, pro Kopf ${hasHeads ? scoreText(mode, t.perHead) : 'keine Angabe'}`}>
                  <Typography sx={{ width: lg ? 36 : 20, textAlign: 'right', fontWeight: 900, color: 'text.secondary', fontSize: lg ? '1.6rem' : '0.95rem', flexShrink: 0 }}>
                    {t.rank ?? i + 1}
                  </Typography>
                  <GroupBadge group={t} size={lg ? (compact ? 44 : 60) : 36} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" alignItems="baseline" justifyContent="space-between" spacing={1} sx={{ minWidth: 0 }}>
                      <Typography noWrap sx={{ fontWeight: 800, fontSize: lg ? '1.7rem' : '1rem', minWidth: 0 }}>{t.name}</Typography>
                      <Typography sx={{ fontWeight: 900, fontVariantNumeric: 'tabular-nums', fontSize: lg ? '1.7rem' : '1rem', whiteSpace: 'nowrap' }}>
                        {scoreText(mode, t.total)}
                      </Typography>
                    </Stack>
                    {/* schlank: wenig helle Fläche auf dem Fernseher */}
                    <Box sx={{ height: lg ? (compact ? 8 : 14) : 12, borderRadius: 99, bgcolor: 'action.hover', overflow: 'hidden', my: lg ? 0.75 : 0.5 }}>
                      <Box sx={{
                        height: '100%', width: `${pct}%`, borderRadius: 99,
                        background: `linear-gradient(90deg, ${alpha(color, 0.65)}, ${color})`,
                        transition: 'width 0.8s ease', '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                      }} />
                    </Box>
                    {!compact && (
                      <Typography noWrap color="text.secondary" sx={{ fontSize: lg ? '1.1rem' : '0.75rem' }}>
                        {teamInfo(t, mode, lg ? 3 : 1)}
                      </Typography>
                    )}
                  </Box>
                  {/* kompakt (viele Teams): einzeilig; „Ø pro Kopf“ steht nur in der Unterzeile, der Ø-Sieger ist ein ★
                      am Wert statt des breiten Chips – gleiche Spaltenbreite in allen Zeilen, damit die Balken vergleichbar bleiben */}
                  <Box sx={{ textAlign: 'right', flexShrink: 0, minWidth: lg ? (compact ? 140 : 120) : 72 }}>
                    {!compact && (
                      <Typography sx={{ fontSize: lg ? '0.95rem' : '0.68rem', color: 'text.secondary', lineHeight: 1.2 }}>Ø pro Kopf</Typography>
                    )}
                    <Typography sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', fontSize: lg ? '1.5rem' : '0.95rem',
                      ...(compact && t.perHeadRank === 1 && { color: 'warning.main' }) }}
                      aria-label={compact && t.perHeadRank === 1 ? `Ø-Sieger: ${hasHeads ? scoreText(mode, t.perHead) : ''}` : undefined}>
                      {compact && t.perHeadRank === 1 ? '★ ' : ''}{hasHeads ? scoreText(mode, t.perHead) : '–'}
                    </Typography>
                    {!compact && t.perHeadRank === 1 && (
                      <Chip size="small" label="Ø-Sieger" color="warning"
                        sx={{ fontWeight: 800, height: lg ? 28 : 20, fontSize: lg ? '0.95rem' : '0.68rem', mt: 0.25 }} />
                    )}
                  </Box>
                  {/* Leuchtebene als letztes Kind: Stack-Abstände (Margin) treffen sonst den Inhalt */}
                  {flash?.ids.has(t.groupId) && <Box key={flash.at} className="hs-flash" aria-hidden sx={{ ...flashLayerSx, margin: '0 !important' }} />}
                </Stack>
              );
            })}
          </Stack>
        )}
      </Box>
    </Card>
  );
}

export default memo(TeamBoard);
