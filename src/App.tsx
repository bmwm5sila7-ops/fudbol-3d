import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FootballCatchEngine } from './game/FootballCatchEngine';
import { BALL_STYLES } from './game/textures';
import { CatchFeedback, GameSnapshot } from './game/types';

const INITIAL_SNAPSHOT: GameSnapshot = {
  phase: 'menu',
  score: 0,
  highScore: 0,
  stage: 1,
  lives: 5,
  maxLives: 5,
  catchesInStage: 0,
  perfectCatches: 0,
  totalShots: 0,
  isNewRecord: false,
  muted: false,
  webglError: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FootballCatchEngine | null>(null);

  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [feedback, setFeedback] = useState<CatchFeedback | null>(null);
  const [menuTab, setMenuTab] = useState<'play' | 'rules'>('play');
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new FootballCatchEngine(mountEl, {
      onSnapshot: (next) => {
        setSnapshot(next);
      },
      onFeedback: (item) => {
        setFeedback(item);
        if (feedbackTimerRef.current) {
          window.clearTimeout(feedbackTimerRef.current);
        }
        feedbackTimerRef.current = window.setTimeout(() => {
          setFeedback(null);
        }, item.kind === 'stage' ? 1900 : 1050);
      },
    });
    engineRef.current = engine;

    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    setMenuTab('play');
    engineRef.current?.startGame();
  };

  const handlePauseToggle = () => {
    if (snapshot.phase === 'playing') {
      engineRef.current?.pauseGame();
    } else if (snapshot.phase === 'paused') {
      engineRef.current?.resumeGame();
    }
  };

  const handleRestart = () => {
    engineRef.current?.startGame();
  };

  const handleReturnMenu = () => {
    setMenuTab('play');
    engineRef.current?.returnToMenu();
  };

  const handleToggleMute = () => {
    engineRef.current?.toggleMute();
  };

  const handleMobileCatchTrigger = () => {
    if (snapshot.phase === 'playing') {
      engineRef.current?.triggerCatchAction();
    }
  };

  const stageProgressPct = (snapshot.catchesInStage / 10) * 100;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#08111e] text-slate-50 select-none">
      {/* Dedicated Three.js WebGL Mount */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full cursor-crosshair"
        aria-label="3D Futbol maydoni"
      />

      {/* Graceful WebGL Fallback */}
      {snapshot.webglError && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#08111e] p-6">
          <div className="max-w-md w-full rounded-xl bg-[#0e1b2e] border border-white/15 p-6 text-center space-y-4">
            <Shield className="w-10 h-10 text-emerald-400 mx-auto" />
            <h1 className="font-display text-2xl font-bold tracking-wide text-white">
              FOOTBALL CATCH 3D
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Brauzeringizda 3D WebGL konteksti vaqtincha to‘xtatildi. Sahifani yangilab qayta urinib ko‘ring.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              Sahifani Yangilash
            </button>
          </div>
        </div>
      )}

      {/* Top HUD Bar */}
      <header className="absolute top-0 left-0 right-0 z-20 pointer-events-none px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 rounded-xl bg-[#0a1424]/88 border border-white/12 px-3.5 py-2.5 sm:px-5 sm:py-3 shadow-lg pointer-events-auto">
          {/* Left: Brand & Stage */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex flex-col min-w-0">
              <span className="font-display text-sm sm:text-lg font-bold tracking-wide text-white whitespace-nowrap truncate">
                FOOTBALL CATCH 3D
              </span>
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="font-medium text-emerald-400 whitespace-nowrap">
                  Bosqich {snapshot.stage}
                </span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-mono-num text-slate-300 whitespace-nowrap">
                  {snapshot.catchesInStage}/10
                </span>
                <div className="hidden sm:block w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-200"
                    style={{ width: `${stageProgressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Center: Score, High Score & Lives */}
          <div className="flex items-center gap-4 sm:gap-7">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] sm:text-xs font-medium text-slate-400">Hisob</span>
              <span className="font-mono-num text-lg sm:text-2xl font-bold text-white">
                {snapshot.score}
              </span>
            </div>

            <span aria-hidden="true" className="text-slate-600 hidden xs:inline">/</span>

            <div className="hidden sm:flex items-baseline gap-1.5">
              <span className="text-xs font-medium text-slate-400">Rekord</span>
              <span className="font-mono-num text-lg font-bold text-amber-400">
                {snapshot.highScore}
              </span>
            </div>

            <div className="flex items-center gap-1.5" aria-label={`Jonlar: ${snapshot.lives} / ${snapshot.maxLives}`}>
              <div className="flex items-center gap-0.5 sm:gap-1">
                {Array.from({ length: snapshot.maxLives }).map((_, idx) => {
                  const active = idx < snapshot.lives;
                  return (
                    <Heart
                      key={idx}
                      className={`w-4 h-4 sm:w-4.5 sm:h-4.5 transition-transform duration-150 ${
                        active
                          ? 'text-rose-500 fill-rose-500'
                          : 'text-slate-700 fill-slate-800'
                      }`}
                    />
                  );
                })}
              </div>
              <span className="font-mono-num text-xs text-slate-300 hidden md:inline">
                {snapshot.lives}/{snapshot.maxLives}
              </span>
            </div>
          </div>

          {/* Right: Audio, Pause, Restart Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              title={snapshot.muted ? 'Ovozni yoqish' : 'Ovozni o‘chirish'}
              aria-label={snapshot.muted ? 'Ovozni yoqish' : 'Ovozni o‘chirish'}
              className="h-10 px-2.5 sm:px-3 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/10 text-slate-100 flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {snapshot.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
              <span className="hidden md:inline">{snapshot.muted ? 'Ovoz o‘chiq' : 'Ovoz'}</span>
            </button>

            {(snapshot.phase === 'playing' || snapshot.phase === 'paused') && (
              <>
                <button
                  type="button"
                  onClick={handlePauseToggle}
                  title={snapshot.phase === 'paused' ? 'Davom ettirish' : 'Pauza'}
                  aria-label={snapshot.phase === 'paused' ? 'Davom ettirish' : 'Pauza'}
                  className="h-10 px-2.5 sm:px-3 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/10 text-slate-100 flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {snapshot.phase === 'paused' ? (
                    <Play className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Pause className="w-4 h-4 text-amber-400" />
                  )}
                  <span className="hidden md:inline">
                    {snapshot.phase === 'paused' ? 'Davom' : 'Pauza'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleRestart}
                  title="Qayta boshlash"
                  aria-label="Qayta boshlash"
                  className="h-10 px-2.5 sm:px-3 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/10 text-slate-100 flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-sky-400" />
                  <span className="hidden lg:inline">Qayta</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Non-blocking Catch / Stage Feedback Toast */}
      {feedback && snapshot.phase === 'playing' && (
        <div
          key={feedback.id}
          className="absolute top-20 sm:top-24 left-1/2 -translate-x-1/2 z-20 pointer-events-none animate-pop-in"
        >
          <div
            className={`px-5 py-2.5 rounded-xl border shadow-xl text-center ${
              feedback.kind === 'stage'
                ? 'bg-[#10251c]/95 border-amber-400/50 text-amber-300'
                : feedback.kind === 'perfect'
                  ? 'bg-[#0c261c]/92 border-emerald-400/50 text-emerald-300'
                  : feedback.kind === 'miss'
                    ? 'bg-[#2a1216]/92 border-rose-400/50 text-rose-300'
                    : 'bg-[#0c1a2c]/92 border-sky-400/40 text-white'
            }`}
          >
            <div className="font-display text-base sm:text-xl font-bold tracking-wide whitespace-nowrap">
              {feedback.text}
            </div>
            {feedback.subtext && (
              <div className="text-xs text-slate-300 mt-0.5 whitespace-nowrap">
                {feedback.subtext}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Start Menu Overlay */}
      {snapshot.phase === 'menu' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#060d18]/65">
          <div className="w-full max-w-lg rounded-2xl bg-[#0c1728]/95 border border-white/15 p-6 sm:p-8 shadow-2xl animate-pop-in">
            <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-wide text-white text-balance">
                  FOOTBALL CATCH 3D
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 mt-1">
                  3D stadion darvozabon o‘yini · Darvozangizni himoya qiling
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-xs text-slate-400">Rekord</div>
                <div className="font-mono-num text-xl sm:text-2xl font-bold text-amber-400 flex items-center justify-end gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-400" />
                  {snapshot.highScore}
                </div>
              </div>
            </div>

            {/* Mode Tabs: Play vs Rules */}
            <div className="flex items-center gap-1 p-1 bg-slate-900/90 rounded-lg border border-white/10 mt-5">
              <button
                type="button"
                onClick={() => setMenuTab('play')}
                className={`flex-1 h-10 px-3 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center justify-center gap-2 ${
                  menuTab === 'play'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Play className="w-4 h-4" />
                O‘yinni Boshlash
              </button>
              <button
                type="button"
                onClick={() => setMenuTab('rules')}
                className={`flex-1 h-10 px-3 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center justify-center gap-2 ${
                  menuTab === 'rules'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                O‘yin Qoidalari
              </button>
            </div>

            {menuTab === 'play' ? (
              <div className="mt-5 space-y-5">
                <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm">
                  <div className="rounded-xl bg-slate-900/80 border border-white/8 p-3.5">
                    <div className="font-semibold text-white mb-1">Kompyuterda</div>
                    <p className="text-slate-300 leading-relaxed">
                      Sichqoncha yoki <span className="font-mono-num text-emerald-400">A/D</span>,{' '}
                      <span className="font-mono-num text-emerald-400">←/→</span>,{' '}
                      <span className="font-mono-num text-emerald-400">Space</span> bilan tuting.
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-900/80 border border-white/8 p-3.5">
                    <div className="font-semibold text-white mb-1">Telefonda</div>
                    <p className="text-slate-300 leading-relaxed">
                      Ekranni barmoq bilan surib qo‘lqoplarni boshqaring va bosib tuting.
                    </p>
                  </div>
                </div>

                {/* Ball Varieties Preview */}
                <div>
                  <div className="text-xs font-medium text-slate-400 mb-2">
                    To‘p turlari (bosqichlar oshgani sari ochiladi)
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-200">
                    {Object.values(BALL_STYLES).map((style) => (
                      <div key={style.id} className="flex items-center gap-1.5">
                        <span
                          className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                          style={{ backgroundColor: style.primaryColor }}
                        />
                        <span>{style.nameUz}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleStart}
                  className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-display text-lg font-bold tracking-wide transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-lg"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  BOSHLASH
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
                <div className="space-y-2">
                  <p>
                    <strong className="text-white">1. Maqsad:</strong> Turli burchaklardan darvoza tomon uchib kelayotgan futbol to‘plarini qo‘lqoplar yordamida tutib qoling.
                  </p>
                  <p>
                    <strong className="text-white">2. Hisob va Jonlar:</strong> Har bir tutilgan to‘p uchun <span className="text-emerald-400 font-semibold">+1 hisob</span> beriladi. O‘tkazib yuborilgan to‘p jonlaringizni kamaytiradi (jami 5 ta jon).
                  </p>
                  <p>
                    <strong className="text-white">3. Bosqichlar:</strong> Har <span className="text-amber-400 font-semibold">10 ta muvaffaqiyatli tutishdan</span> so‘ng yangi bosqich ochiladi, to‘plar tezligi va aylanishi oshadi.
                  </p>
                  <p>
                    <strong className="text-white">4. Aniq Vaqt Mexanikasi:</strong> To‘p nishon halqasi yashil rangga kirganda sichqonchani bosing yoki <span className="font-mono-num text-emerald-400">Space</span> tugmasini bosing — qo‘lqoplar tezkor refleks bilan tutadi.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleStart}
                  className="w-full h-11 mt-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-base font-bold tracking-wide transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  O‘yinni Boshlash
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {snapshot.phase === 'paused' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#060d18]/72">
          <div className="w-full max-w-sm rounded-2xl bg-[#0c1728]/95 border border-white/15 p-6 shadow-2xl text-center space-y-5 animate-pop-in">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
                O‘YIN TO‘XTATILDI
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Hisob: <span className="font-mono-num text-white font-semibold">{snapshot.score}</span>
                {' · '}
                Bosqich: <span className="font-mono-num text-emerald-400 font-semibold">{snapshot.stage}</span>
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handlePauseToggle}
                className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                Davom Ettirish
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="w-full h-11 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Qayta Boshlash
              </button>
              <button
                type="button"
                onClick={handleReturnMenu}
                className="w-full h-11 rounded-xl bg-transparent hover:bg-slate-800/70 border border-white/10 text-slate-300 font-medium text-sm transition-colors cursor-pointer"
              >
                Bosh Menyuga Qaytish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {snapshot.phase === 'gameover' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#060d18]/78">
          <div className="w-full max-w-md rounded-2xl bg-[#0c1728]/95 border border-white/15 p-6 sm:p-7 shadow-2xl text-center space-y-5 animate-pop-in">
            <div>
              {snapshot.isNewRecord && (
                <div className="text-xs font-semibold text-amber-400 mb-1 flex items-center justify-center gap-1.5">
                  <Trophy className="w-4 h-4" />
                  Yangi Rekord O‘rnatildi!
                </div>
              )}
              <h2 className="font-display text-3xl font-bold tracking-wide text-white">
                O‘YIN TUGADI
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Ajoyib harakat! Natijalaringiz bilan tanishing:
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-left">
              <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">Yakuniy Hisob</div>
                <div className="font-mono-num text-2xl font-bold text-white mt-0.5">
                  {snapshot.score}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">Eng Yuqori Rekord</div>
                <div className="font-mono-num text-2xl font-bold text-amber-400 mt-0.5">
                  {snapshot.highScore}
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">Erishilgan Bosqich</div>
                <div className="font-mono-num text-xl font-bold text-emerald-400 mt-0.5">
                  {snapshot.stage}-bosqich
                </div>
              </div>
              <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">Aniq Vaqt Tutishlar</div>
                <div className="font-mono-num text-xl font-bold text-sky-400 mt-0.5">
                  {snapshot.perfectCatches}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleRestart}
                className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-base font-bold tracking-wide transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                QAYTA BOSHLASH
              </button>
              <button
                type="button"
                onClick={handleReturnMenu}
                className="w-full h-11 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
              >
                Bosh Menyu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Bottom Control Bar during Active Gameplay */}
      {snapshot.phase === 'playing' && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3 w-full max-w-xl flex justify-center">
          <div className="flex items-center gap-3 rounded-xl bg-[#0a1424]/85 border border-white/10 px-4 py-2 text-xs text-slate-300 shadow-lg pointer-events-auto">
            <span className="hidden sm:inline whitespace-nowrap">
              Sichqoncha / A-D / ← →: Harakat
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-600">·</span>
            <span className="hidden sm:inline whitespace-nowrap">
              Bosish / Space: Refleks tutish
            </span>
            <span className="sm:hidden whitespace-nowrap">
              Surish: Harakat
            </span>
            <button
              type="button"
              onClick={handleMobileCatchTrigger}
              className="sm:hidden px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs whitespace-nowrap cursor-pointer"
            >
              Tutish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
