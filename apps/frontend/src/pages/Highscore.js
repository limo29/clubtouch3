import React, { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, CircularProgress, IconButton, Snackbar, Stack, ToggleButton, ToggleButtonGroup, Tooltip,
  Typography, useMediaQuery, useTheme,
} from '@mui/material';
import FlagIcon from '@mui/icons-material/Flag';
import TuneIcon from '@mui/icons-material/Tune';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import useHighscoreLogic, { HS_DISPLAY_PUT_URL } from '../hooks/useHighscoreLogic';
import useClubscoreEvents from '../hooks/useClubscoreEvents';
import useFullscreen from '../hooks/useFullscreen';
import { useNow, useRankChanges } from '../components/highscore/useRankChanges';
import useHeldData from '../components/highscore/useHeldData';
import useRotatingView from '../components/highscore/useRotatingView';
import Board from '../components/highscore/Board';
import TeamBoard from '../components/highscore/TeamBoard';
import GoalsSection from '../components/highscore/GoalsSection';
import GoalOverlay from '../components/highscore/GoalOverlay';
import Ticker from '../components/highscore/Ticker';
import StatusBar from '../components/highscore/StatusBar';
import RotateProgress from '../components/highscore/RotateProgress';
import DisplayMenu from '../components/highscore/DisplayMenu';
import DisplaySettingsDialog from '../components/highscore/DisplaySettingsDialog';
import GoalsDialog, { goalsApiError } from '../components/highscore/GoalsDialog';
import ArchiveDialog, { ARCHIVE_QUERY } from '../components/highscore/ArchiveDialog';
import ResetYearDialog from '../components/highscore/ResetYearDialog';
import DisplayPageBar, { BarButton } from '../components/display/DisplayPageBar';
import { buildTickerItems } from '../components/highscore/tickerItems';
import { VIEW_LABELS, dateDE, timeHM } from '../components/highscore/format';

const DAY_EMPTY = 'Heute noch keine Wertung – der erste Kauf zählt!';
const YEAR_EMPTY = 'In diesem Jahr noch keine Wertung – der erste Kauf zählt!';
const TEAM_EMPTY = 'Noch keine Team-Wertung – Kunden einem Team zuordnen und los geht’s!';
// über AppBar (1100) und Drawer (1200), unter Dialogen/Menüs (1300)
const FULLSCREEN_Z = 1210;

/**
 * Interner Clubscore (/highscore): Live-Wertungen, Ziele, Anzeige-Steuerung.
 * Der Umschalter „Ansicht“ wirkt nur auf diese Seite (localView, nicht gespeichert); was die Bildschirme
 * über der Theke zeigen, wird nur im Dialog „Einstellungen“ geändert. Früher schaltete der Umschalter alle
 * Bildschirme um und blieb oft versehentlich so stehen.
 */
export default function Highscore() {
  const theme = useTheme();
  const isMdUp = useMediaQuery(theme.breakpoints.up('md'));
  const queryClient = useQueryClient();
  const { isAdmin, can } = useAuth();
  const canEdit = can('editClubscore');

  const hs = useHighscoreLogic();
  const { data: liveData, display, setDisplay } = hs;
  const now = useNow(15000);
  const [localView, setLocalView] = useState(null); // null = wie die Bildschirme
  const shownView = localView ?? display.view;
  const viewDisplay = useMemo(() => ({ ...display, view: shownView }), [display, shownView]);
  const { view, rotating, cycle, seconds } = useRotatingView(viewDisplay);
  const { overlay, dismissOverlay, tickerEvents, holding } = useClubscoreEvents(liveData.events, {
    dayStart: liveData.period?.dayStart,
    enabled: !hs.loading && !!hs.lastUpdated,
  });
  // während einer Einblendung den Stand davor zeigen (wie auf dem TV); Dialoge arbeiten mit den Live-Daten
  const { data, released } = useHeldData(liveData, holding);
  const marks = useRankChanges(data, { allowBulk: released });

  const [dialog, setDialog] = useState(null); // 'goals' | 'display' | 'archive' | 'reset'
  const [menuOpen, setMenuOpen] = useState(false);
  const [screensOpen, setScreensOpen] = useState(false);
  const [snack, setSnack] = useState(null);
  const fs = useFullscreen({ hold: menuOpen || screensOpen || !!dialog });

  const { data: archive = [] } = useQuery({
    ...ARCHIVE_QUERY,
    staleTime: 10 * 60 * 1000,
  });

  const tickerItems = useMemo(
    () => buildTickerItems(data, tickerEvents, { lastArchive: archive[0] }),
    [data, tickerEvents, archive]
  );

  const saveDisplay = useMutation({
    mutationFn: async (next) => (await api.put(HS_DISPLAY_PUT_URL, next)).data,
    onMutate: (next) => {
      const prev = display;
      setDisplay(next);
      return { prev };
    },
    onError: (err, _next, ctx) => {
      if (ctx?.prev) setDisplay(ctx.prev);
      setSnack({ severity: 'error', msg: goalsApiError(err, 'Anzeige konnte nicht gespeichert werden.') });
    },
    onSuccess: (res) => {
      if (res && typeof res === 'object' && res.view) setDisplay((d) => ({ ...d, ...res }));
    },
  });

  const closeDialog = useCallback(() => setDialog(null), []);

  // nur die eigene Anzeige; zurück auf „wie die Bildschirme“, sobald sie wieder übereinstimmt
  const onViewChange = (_, v) => {
    if (!v) return;
    setLocalView(v === display.view ? null : v);
  };

  const period = data.period || {};
  const mode = view === 'count' ? 'COUNT' : 'AMOUNT';
  const boardKinds = display.board === 'day' ? ['day'] : display.board === 'year' ? ['year'] : ['day', 'year'];
  const fill = isMdUp;
  const single = boardKinds.length === 1;

  const renderBoard = (kind) => {
    const isDay = kind === 'day';
    const title = isDay ? 'Tageswertung' : 'Jahreswertung';
    const subtitle = isDay
      ? `seit ${period.dayStart ? timeHM(period.dayStart) : '06:00'} Uhr`
      : `seit ${period.yearStart ? dateDE(period.yearStart) : '01.01.'}${period.yearManualReset ? ' (zurückgesetzt)' : ''}`;
    if (view === 'teams') {
      const tb = isDay ? data.teams?.daily?.amount : data.teams?.yearly?.amount;
      return (
        <TeamBoard key={kind} title={`${title} · Teams`} subtitle={subtitle} board={tb} mode="AMOUNT" allowBulk={released}
          fill={fill} emptyText={TEAM_EMPTY} />
      );
    }
    const scope = isDay ? 'daily' : 'yearly';
    const key = `${scope}.${view === 'count' ? 'count' : 'amount'}`;
    return (
      <Board key={`${kind}-${view === 'count' ? 'count' : 'amount'}`} title={title} subtitle={subtitle} board={data[scope]?.[view === 'count' ? 'count' : 'amount']}
        mode={mode} marks={marks} marksKey={key} now={now} fill={fill}
        columns={single ? 3 : 2} podiumHeight={single ? 200 : 160} minRow={30} dense={fill} emptyText={isDay ? DAY_EMPTY : YEAR_EMPTY} />
    );
  };

  const toolbarHidden = fs.isFull && !fs.controlsVisible;

  const viewToggle = (
    <ToggleButtonGroup exclusive size="small" value={shownView} onChange={onViewChange}
      aria-label="Ansicht auf dieser Seite"
      sx={{ flexShrink: 0, width: { xs: '100%', sm: 'auto' }, '& .MuiToggleButton-root': { flex: { xs: 1, sm: 'none' }, minHeight: 40, px: { xs: 1, sm: 1.75 }, py: 0.5, textTransform: 'none', fontWeight: 700 } }}>
      {['amount', 'count', 'teams', 'rotate'].map((v) => (
        <ToggleButton key={v} value={v} aria-label={VIEW_LABELS[v]}>{VIEW_LABELS[v]}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );

  return (
    <Box sx={fs.isFull
      ? { position: 'fixed', inset: 0, zIndex: FULLSCREEN_Z, bgcolor: 'background.default', p: 2, display: 'flex', flexDirection: 'column', gap: 1.5, overflow: 'auto' }
      : { display: 'flex', flexDirection: 'column', gap: 1.5, minWidth: 0, height: isMdUp ? 'calc(100dvh - 80px)' : 'auto' }}>

      {/* Leiste: gleicher Aufbau wie auf der Seite Werbung (DisplayPageBar) */}
      <Box sx={{ flexShrink: 0, opacity: toolbarHidden ? 0 : 1, transition: 'opacity 0.4s', pointerEvents: toolbarHidden ? 'none' : 'auto' }}>
        <DisplayPageBar content="highscore" onDialogChange={setScreensOpen}
          onScreensSaved={() => setSnack({ severity: 'success', msg: 'Bildschirm-Belegung gespeichert.' })}
          status={<StatusBar status={hs.status} offlineSince={hs.offlineSince} lastUpdated={hs.lastUpdated} period={period} />}
          extra={(
            <Stack direction="row" alignItems="center">
              <DisplayMenu isAdmin={isAdmin} onOpenChange={setMenuOpen}
                onArchive={() => setDialog('archive')} onReset={() => setDialog('reset')} />
              {fs.supported && (
                <Tooltip title={fs.isFull ? 'Vollbild beenden' : 'Vollbild'}>
                  <IconButton onClick={fs.toggle} aria-label={fs.isFull ? 'Vollbild beenden' : 'Vollbild'} sx={{ width: 40, height: 40 }}>
                    {fs.isFull ? <FullscreenExitIcon /> : <FullscreenIcon />}
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          )}>
          {canEdit && <BarButton startIcon={<FlagIcon />} onClick={() => setDialog('goals')}>Tagesziele</BarButton>}
          <BarButton startIcon={<TuneIcon />} onClick={() => setDialog('display')}>Einstellungen</BarButton>
        </DisplayPageBar>
        {/* Ansicht: nur diese Seite. Daneben, was die Bildschirme zeigen (Klick öffnet die Einstellungen). */}
        <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ xs: 'stretch', sm: 'center' }} spacing={{ xs: 0.5, sm: 1.5 }} sx={{ mt: 1.25 }}>
          <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
            Ansicht:
          </Typography>
          <Box sx={{ display: 'flex', minWidth: 0 }}>{viewToggle}</Box>
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ flexWrap: 'wrap' }}>
            <Button size="small" color="inherit" onClick={() => setDialog('display')}
              sx={{ textTransform: 'none', color: 'text.secondary', fontWeight: 400 }}>
              Bildschirme zeigen: <Box component="strong" sx={{ ml: 0.5, color: 'text.primary' }}>{VIEW_LABELS[display.view] || 'Umsatz'}</Box>
            </Button>
            {localView && (
              <Button size="small" onClick={() => setLocalView(null)} sx={{ textTransform: 'none' }}>
                Wie Bildschirme
              </Button>
            )}
          </Stack>
          {rotating && (
            <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', md: 'block' } }}>
              wechselt alle {seconds} s ({display.rotateViews.map((v) => VIEW_LABELS[v]).join(', ')})
            </Typography>
          )}
        </Stack>
        <Box sx={{ mt: 1 }}>
          <RotateProgress active={rotating} cycle={cycle} seconds={seconds} />
        </Box>
      </Box>

      {hs.loading ? (
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', py: 8 }}>
          <Stack alignItems="center" spacing={2}>
            <CircularProgress />
            <Typography color="text.secondary">Clubscore wird geladen …</Typography>
          </Stack>
        </Box>
      ) : (
        <>
          {hs.error && !hs.lastUpdated && (
            <Alert severity="error" action={<Button color="inherit" size="small" onClick={hs.refresh}>Erneut versuchen</Button>}>
              Clubscore konnte nicht geladen werden.
            </Alert>
          )}
          <GoalsSection goals={data.goals} columnsMax={4} />
          <Box sx={{
            flex: fill ? 1 : 'none', minHeight: 0, display: 'grid', gap: 1.5,
            gridTemplateColumns: { xs: '1fr', md: single ? '1fr' : 'repeat(2, minmax(0, 1fr))' },
          }}>
            {boardKinds.map(renderBoard)}
          </Box>
          {display.ticker && <Ticker items={tickerItems} />}
        </>
      )}

      <GoalOverlay event={overlay} onDone={dismissOverlay} />

      <GoalsDialog open={dialog === 'goals'} onClose={closeDialog} goalsProgress={liveData.goals} canEdit={canEdit}
        onSaved={(res) => {
          if (res && Array.isArray(res.goals)) hs.patchData({ goals: res });
          setSnack({ severity: 'success', msg: 'Tagesziele gespeichert.' });
        }} />
      <DisplaySettingsDialog open={dialog === 'display'} onClose={closeDialog} display={display} canEdit={canEdit}
        saving={saveDisplay.isPending}
        error={saveDisplay.isError ? goalsApiError(saveDisplay.error, 'Anzeige konnte nicht gespeichert werden.') : ''}
        onSave={(next) => saveDisplay.mutate(next, {
          onSuccess: () => { closeDialog(); setSnack({ severity: 'success', msg: 'Einstellungen für alle Clubscore-Bildschirme gespeichert.' }); },
        })} />
      <ArchiveDialog open={dialog === 'archive'} onClose={closeDialog} />
      {isAdmin && (
        <ResetYearDialog open={dialog === 'reset'} onClose={closeDialog} yearlyEntries={liveData.yearly?.amount?.entries || []}
          period={period}
          onDone={(msg) => {
            setSnack({ severity: 'success', msg });
            hs.refresh();
            queryClient.invalidateQueries({ queryKey: ARCHIVE_QUERY.queryKey });
          }} />
      )}

      <Snackbar open={!!snack} autoHideDuration={5000} onClose={() => setSnack(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} sx={{ zIndex: 1400 }}>
        {snack ? <Alert severity={snack.severity} variant="filled" onClose={() => setSnack(null)}>{snack.msg}</Alert> : <span />}
      </Snackbar>
    </Box>
  );
}
