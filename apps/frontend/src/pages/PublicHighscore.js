import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Box, Chip, CircularProgress, CssBaseline, Stack, ThemeProvider, Typography,
  createTheme, useMediaQuery,
} from '@mui/material';
import WifiOffIcon from '@mui/icons-material/WifiOff';
import api from '../services/api';
import useHighscoreLogic from '../hooks/useHighscoreLogic';
import useClubscoreEvents from '../hooks/useClubscoreEvents';
import useFullscreen from '../hooks/useFullscreen';
import useWakeLock from '../hooks/useWakeLock';
import { DISPLAY_ACCENT, DISPLAY_COLORS, DISPLAY_FONTS, FullscreenButton, ScreenProgress } from '../components/display/StageChrome';
import { useNow, useRankChanges } from '../components/highscore/useRankChanges';
import useHeldData from '../components/highscore/useHeldData';
import useRotatingView from '../components/highscore/useRotatingView';
import Board from '../components/highscore/Board';
import TeamBoard from '../components/highscore/TeamBoard';
import GoalsSection from '../components/highscore/GoalsSection';
import GoalOverlay from '../components/highscore/GoalOverlay';
import Ticker from '../components/highscore/Ticker';
import RotateProgress from '../components/highscore/RotateProgress';
import TvStage from '../components/highscore/TvStage';
import { buildTickerItems } from '../components/highscore/tickerItems';
import { VIEW_LABELS, dateDE, timeHM } from '../components/highscore/format';

// Reines Schwarz: auf Fernsehern im dunklen Clubraum wirkt jedes Grau wie eine leuchtende Fläche
const BG = '#000';
// nur für Screenreader sichtbar
const visuallyHidden = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0, m: -1, p: 0 };
const DAY_EMPTY = 'Heute noch keine Wertung – der erste Kauf zählt!';
const YEAR_EMPTY = 'In diesem Jahr noch keine Wertung – der erste Kauf zählt!';
const TEAM_EMPTY = 'Noch keine Team-Wertung – der erste Kauf eines Teams zählt!';
const URL_VIEWS = ['amount', 'count', 'teams', 'rotate'];
const URL_BOARDS = ['both', 'day', 'year'];

// Die öffentliche Anzeige ist immer dunkel, egal welcher Farbmodus im Browser gespeichert ist.
// Schrift und Signalfarben wie auf dem Werbe-Bildschirm daneben (Inter, Grün/Rot/Gelb der Folien).
const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: DISPLAY_ACCENT },
    success: { main: DISPLAY_COLORS.green },
    error: { main: DISPLAY_COLORS.red },
    warning: { main: DISPLAY_COLORS.amber },
    info: { main: DISPLAY_COLORS.amber }, // „NEU“ in der Rangliste
    text: { primary: DISPLAY_COLORS.white },
    background: { default: BG, paper: BG },
    divider: 'rgba(255,255,255,0.10)',
  },
  typography: { fontFamily: DISPLAY_FONTS.text },
});

/** URL-Parameter (view, board, ticker=0|1) haben Vorrang; fehlende Werte kommen live vom Server. */
const useEffectiveDisplay = (serverDisplay) => {
  const [params] = useSearchParams();
  const view = params.get('view');
  const board = params.get('board');
  const ticker = params.get('ticker');
  return useMemo(() => ({
    ...serverDisplay,
    ...(URL_VIEWS.includes(view) ? { view } : {}),
    ...(URL_BOARDS.includes(board) ? { board } : {}),
    ...(ticker === '0' || ticker === '1' ? { ticker: ticker === '1' } : {}),
  }), [serverDisplay, view, board, ticker]);
};

/**
 * Verbindungsstatus: nur sichtbar, wenn die Verbindung weg ist (sonst stünden alte Zahlen ohne Hinweis da).
 * Im Normalfall nichts – jeder Platz auf der Bühne gehört den Ranglisten.
 */
function StatusChip({ hs, lg }) {
  if (hs.status === 'live') return null;
  const stand = hs.lastUpdated ? timeHM(hs.lastUpdated) : timeHM(hs.offlineSince || new Date());
  return (
    <Chip role="status" aria-live="polite" color="warning" variant="outlined" icon={<WifiOffIcon />}
      label={`Verbindung weg – Stand ${stand}`}
      sx={{ bgcolor: '#000', fontWeight: 700, ...(lg && { height: 48, fontSize: '1.3rem', px: 1, '& .MuiChip-icon': { fontSize: 28 } }) }} />
  );
}

function Content() {
  const isMdUp = useMediaQuery(darkTheme.breakpoints.up('md'));
  const hs = useHighscoreLogic();
  const display = useEffectiveDisplay(hs.display);
  const now = useNow(15000);
  const { view, rotating, cycle, seconds } = useRotatingView(display);
  const { overlay, dismissOverlay, tickerEvents, holding } = useClubscoreEvents(hs.data.events, {
    dayStart: hs.data.period?.dayStart,
    enabled: !hs.loading && !!hs.lastUpdated,
  });
  // während einer Einblendung den Stand davor zeigen, damit Aufleuchten/Gleiten danach sichtbar sind
  const { data, released } = useHeldData(hs.data, holding);
  const marks = useRankChanges(data, { allowBulk: released });
  const fs = useFullscreen({ alwaysAutoHide: true });
  useWakeLock();

  const { data: archive = [] } = useQuery({
    queryKey: ['clubscore-public-archive'],
    queryFn: async () => (await api.get('/public/highscore/archive')).data?.archive || [],
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
  });
  const tickerItems = useMemo(
    () => buildTickerItems(data, tickerEvents, { lastArchive: archive[0] }),
    [data, tickerEvents, archive]
  );

  const period = data.period || {};
  const boardKinds = display.board === 'day' ? ['day'] : display.board === 'year' ? ['year'] : ['day', 'year'];
  const single = boardKinds.length === 1;
  const hasGoals = (data.goals?.goals || []).length > 0;
  const size = isMdUp ? 'lg' : 'md';
  const lg = isMdUp;

  const renderBoard = (kind) => {
    const isDay = kind === 'day';
    const title = isDay ? 'Tageswertung' : 'Jahreswertung';
    // Die Ansicht steht in der Überschrift (es gibt keinen Seitenkopf mehr), wichtig bei „Wechselnd“
    const subtitle = isDay
      ? `seit ${period.dayStart ? timeHM(period.dayStart) : '06:00'} Uhr`
      : `seit ${period.yearStart ? dateDE(period.yearStart) : '01.01.'}`;
    if (view === 'teams') {
      const tb = isDay ? data.teams?.daily?.amount : data.teams?.yearly?.amount;
      return <TeamBoard key={kind} title={`${title} · Teams`} subtitle={subtitle} board={tb} mode="AMOUNT" size={size} fill={lg} emptyText={TEAM_EMPTY} minimal allowBulk={released} />;
    }
    const scope = isDay ? 'daily' : 'yearly';
    const m = view === 'count' ? 'count' : 'amount';
    // key mit Ansicht: beim Wechsel Umsatz ↔ Anzahl neu aufbauen, sonst „gleitet“ die ganze Liste
    return (
      <Board key={`${kind}-${m}`} title={`${title} · ${VIEW_LABELS[view === 'count' ? 'count' : 'amount']}`} subtitle={subtitle} board={data[scope]?.[m]} mode={m.toUpperCase()}
        marks={marks} marksKey={`${scope}.${m}`} now={now} size={size} fill={lg} minimal
        columns={lg ? (single ? 3 : 2) : 1} podiumHeight={lg ? (hasGoals ? (single ? 270 : 208) : (single ? 350 : 300)) : 190} minRow={lg ? 34 : 36}
        emptyText={isDay ? DAY_EMPTY : YEAR_EMPTY} />
    );
  };

  // Kein Seitenkopf: jeder weiß, was der Bildschirm zeigt. Überschrift nur für Screenreader.
  const srTitle = <Typography component="h1" sx={visuallyHidden}>Clubscore</Typography>;

  const body = hs.loading ? (
    <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: lg ? 0 : '60vh' }}>
      <Stack alignItems="center" spacing={3}>
        <CircularProgress size={lg ? 80 : 40} />
        <Typography sx={{ fontSize: lg ? '2rem' : '1.1rem' }} color="text.secondary">Clubscore wird geladen …</Typography>
      </Stack>
    </Box>
  ) : (
    <>
      <GoalsSection goals={data.goals} size={size} />
      <Box sx={{
        flex: lg ? 1 : 'none', minHeight: 0, display: 'grid', gap: lg ? 3 : 1.5,
        gridTemplateColumns: lg && !single ? 'repeat(2, minmax(0, 1fr))' : '1fr',
      }}>
        {boardKinds.map(renderBoard)}
      </Box>
      {display.ticker && <Ticker items={tickerItems} size={lg ? 'lg' : 'sm'} />}
    </>
  );

  return (
    <>
      {lg ? (
        <Box sx={{ position: 'fixed', inset: 0, bgcolor: BG }}>
          <TvStage background={BG} fluid>
            <Box sx={{ position: 'relative', width: '100%', height: '100%', p: 3, display: 'flex', flexDirection: 'column', gap: 2, color: 'text.primary' }}>
              {srTitle}
              {/* schwebt oben rechts, kostet keine Zeile */}
              <Box sx={{ position: 'absolute', top: 16, right: 24, zIndex: 2 }}><StatusChip hs={hs} lg /></Box>
              {body}
            </Box>

          </TvStage>
        </Box>
      ) : (
        <Box sx={{ minHeight: '100dvh', bgcolor: BG, px: 2, py: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {srTitle}
          <StatusChip hs={hs} lg={false} />
          <RotateProgress active={rotating} cycle={cycle} seconds={seconds} />
          {body}
        </Box>
      )}

      {/* außerhalb der skalierten Bühne, sonst bezieht sich position:fixed auf die Bühne */}
      <GoalOverlay event={overlay} onDone={dismissOverlay} />

      {/* wie auf dem Werbe-Bildschirm: Balken an der Unterkante des Bildschirms */}
      {lg && <ScreenProgress active={rotating} cycleKey={cycle} seconds={seconds} />}
      {lg && <FullscreenButton fs={fs} />}
    </>
  );
}

/** Öffentliche Clubscore-Anzeige (/public/highscore) für Fernseher und Handy, ohne Login und ohne Ton. */
export default function PublicHighscore() {
  return (
    <ThemeProvider theme={darkTheme}>
      <CssBaseline />
      <Content />
    </ThemeProvider>
  );
}
