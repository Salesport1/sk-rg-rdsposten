import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Bike,
  ChevronDown,
  ChevronUp,
  Coffee,
  Compass,
  Footprints,
  ListChecks,
  Mail,
  MapPin,
  Package,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Truck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { StockholmMinimap } from './components/StockholmMinimap';
import { StockholmMailEngine } from './game/engine';
import type { DistrictId, HudSnapshot, QualityPreset } from './game/types';
import { DISTRICTS } from './game/worldData';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  quality: 'ultra',
  district: 'full_shift',
  districtName: 'All Districts',
  vehicle: 'foot',
  vehicleLabel: 'On Foot',
  speedKmh: 0,
  isDashing: false,
  isStumbling: false,
  insideBuildingName: null,
  insideBuildingKind: null,
  insideTunnel: false,
  fikaBoostSeconds: 0,
  score: 0,
  deliveriesDone: 0,
  deliveriesTotal: 18,
  lettersRemaining: 9,
  packagesRemaining: 9,
  activeTarget: null,
  targetDistanceM: 0,
  targetBearingDeg: 0,
  nearbyPrompt: null,
  nearbyActionKind: null,
  elapsedSeconds: 0,
  muted: false,
  playerX: 0,
  playerZ: 10,
  playerHeading: Math.PI,
  addresses: [],
  toastMessage: null,
};

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function NordicPostEmblem() {
  return (
    <svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="8" fill="#0b4f78" />
      <rect x="3" y="3" width="42" height="42" rx="6" stroke="#e3b652" strokeWidth="1.5" strokeOpacity="0.7" />
      <path d="M16 14L19 9L24 12.5L29 9L32 14H16Z" fill="#e3b652" />
      <path
        d="M11 20C11 18.8954 11.8954 18 13 18H35C36.1046 18 37 18.8954 37 20V33C37 34.1046 36.1046 35 35 35H13C11.8954 35 11 34.1046 11 33V20Z"
        stroke="#e3b652"
        strokeWidth="2.2"
      />
      <path d="M12 19L24 27.5L36 19" stroke="#e3b652" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StockholmMailEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedDistrict, setSelectedDistrict] = useState<DistrictId>('full_shift');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showManifest, setShowManifest] = useState(false);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new StockholmMailEngine(mount, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && hud.phase === 'playing') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'Enter' && hud.phase === 'title') {
        engineRef.current?.startShift(selectedDistrict);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, selectedDistrict]);

  const handleStart = (dist: DistrictId = selectedDistrict) => {
    setShowManifest(false);
    setDockCollapsed(false);
    engineRef.current?.startShift(dist);
  };

  const handleQualityToggle = () => {
    const next: QualityPreset = hud.quality === 'ultra' ? 'low' : 'ultra';
    engineRef.current?.setQuality(next);
  };

  const VehicleIcon =
    hud.vehicle === 'bike'
      ? Bike
      : hud.vehicle === 'truck'
        ? Truck
        : hud.vehicle === 'boat'
          ? Anchor
          : Footprints;

  const closeBtnClass =
    'inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#c8a96e]/30 bg-[#152534] text-[#e8dcc2] transition-colors hover:border-[#e3b652] hover:bg-[#1c3145] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] active:scale-[0.97]';

  const utilBtnClass =
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#c8a96e]/35 bg-[#101c28]/92 px-3 text-xs font-semibold text-[#e8dcc2] transition-colors hover:border-[#e3b652] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] active:scale-[0.98]';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0c1a27]">
      {/* Isolated WebGL Mount Container */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center bg-gradient-to-r from-[#091520]/94 via-[#0d1e2d]/76 to-transparent p-6 md:p-12">
          <div className="max-w-xl">
            <div className="mb-5 flex items-center gap-4">
              <NordicPostEmblem />
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#e3b652] uppercase">
                  Kungliga Postverket · Stockholm Archipelago
                </p>
                <h1 className="font-display text-4xl font-extrabold tracking-tight text-[#f5efe2] md:text-5xl">
                  Skärgårdsposten
                </h1>
              </div>
            </div>

            <p className="mb-6 max-w-lg text-sm leading-relaxed text-[#cfd9e3] md:text-base">
              Deliver letters and parcels across Stockholm&apos;s naturally flowing waterfront lanes,
              cobblestone alleys, glass towers, and outer Baltic skerries—on foot, by cargo bike,
              postal truck, or mail boat. Walk directly inside cafés, cornershops, and apartment lobbies.
            </p>

            {/* District / Area Assignment Selector */}
            <div className="mb-6">
              <div className="mb-2.5 flex items-center justify-between">
                <p className="text-xs font-semibold tracking-wide text-[#e8dcc2] uppercase">
                  Select Assigned Postal District
                </p>
                <button
                  type="button"
                  onClick={handleQualityToggle}
                  className={utilBtnClass}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#e3b652]" />
                  <span>Graphics: {hud.quality === 'ultra' ? 'Ultra' : 'Low'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {DISTRICTS.map((d) => {
                  const active = selectedDistrict === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDistrict(d.id)}
                      className={`rounded-md border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] ${
                        active
                          ? 'border-[#e3b652] bg-[#163854] text-[#f5efe2]'
                          : 'border-[#c8a96e]/25 bg-[#0f2030]/88 text-[#b9c6d4] hover:border-[#c8a96e]/55 hover:text-white'
                      }`}
                    >
                      <div className="font-display text-sm font-bold leading-tight">{d.name}</div>
                      <div className="mt-0.5 text-[11px] text-[#cfd9e3]/85">{d.swedishName}</div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2.5 text-xs text-[#cfd9e3]">
                {DISTRICTS.find((d) => d.id === selectedDistrict)?.description} · Recommended:{' '}
                <span className="font-semibold text-[#e3b652]">
                  {DISTRICTS.find((d) => d.id === selectedDistrict)?.recommendedVehicle}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => handleStart(selectedDistrict)}
                className="inline-flex h-11 items-center gap-2.5 rounded-md bg-[#e3b652] px-6 font-display text-base font-bold text-[#0c1824] shadow-lg transition-colors hover:bg-[#eec86e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                Begin Dispatch Shift
              </button>
              <span className="text-xs text-[#cfd9e3]">Press Enter to depart</span>
            </div>

            <p className="mt-6 border-t border-[#c8a96e]/25 pt-3 text-xs text-[#b9c6d4]">
              WASD Move · Shift Dash · Mouse Drag Look · E Deliver / Fika · F Board Vehicle · B Bell/Horn · Esc Pause
            </p>
          </div>
        </div>
      )}

      {/* DIEGETIC PLAYING HUD OVERLAY */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4">
          {/* TOP BAR: Diegetic Dispatch Slip (Left) + Field Chart & Utility Controls (Right) */}
          <div className="flex items-start justify-between gap-4">
            <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-md border border-[#c8a96e]/35 bg-[#101c28]/92 px-3.5 py-2 text-xs text-[#f5efe2] shadow-lg">
              <span className="font-display text-sm font-bold text-[#e3b652]">{hud.districtName}</span>
              <span className="text-[#c8a96e]/40" aria-hidden="true">·</span>
              <span className="font-mono-tabular font-semibold">
                {hud.deliveriesDone}/{hud.deliveriesTotal} Stamped
              </span>
              <span className="text-[#c8a96e]/40" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-tabular text-sky-300">
                <Mail className="h-3.5 w-3.5" />
                {hud.lettersRemaining}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-tabular text-[#e3b652]">
                <Package className="h-3.5 w-3.5" />
                {hud.packagesRemaining}
              </span>
              <span className="text-[#c8a96e]/40" aria-hidden="true">·</span>
              <span className="font-mono-tabular text-[#cfd9e3]">{formatTime(hud.elapsedSeconds)}</span>
              <span className="text-[#c8a96e]/40" aria-hidden="true">·</span>
              <span className="font-mono-tabular font-semibold text-emerald-300">{hud.score} kr</span>

              {hud.insideBuildingName && (
                <>
                  <span className="text-[#c8a96e]/40" aria-hidden="true">·</span>
                  <span className="font-semibold text-[#f5c451]">Indoors: {hud.insideBuildingName}</span>
                </>
              )}
              {hud.insideTunnel && (
                <>
                  <span className="text-[#c8a96e]/40" aria-hidden="true">·</span>
                  <span className="font-semibold text-[#f5c451]">Norra Länken Tunnel</span>
                </>
              )}
              {hud.fikaBoostSeconds > 0 && (
                <>
                  <span className="text-[#c8a96e]/40" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-[#f5c451]">
                    <Coffee className="h-3.5 w-3.5" />
                    Fika {hud.fikaBoostSeconds}s
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-col items-end gap-2">
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowManifest((v) => !v)}
                  title="Dispatch Ledger"
                  className={utilBtnClass}
                >
                  <ListChecks className="h-4 w-4 text-[#e3b652]" />
                  <span>Ledger</span>
                </button>
                <button
                  type="button"
                  onClick={handleQualityToggle}
                  title="Toggle Graphics Preset (Low / Ultra)"
                  className={utilBtnClass}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#e3b652]" />
                  <span>{hud.quality === 'ultra' ? 'Ultra' : 'Low'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleMute()}
                  title={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#c8a96e]/35 bg-[#101c28]/92 text-[#e8dcc2] transition-colors hover:border-[#e3b652] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652]"
                >
                  {hud.muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4 text-sky-300" />}
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.setPhase('paused')}
                  title="Pause Shift (Esc)"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#c8a96e]/35 bg-[#101c28]/92 text-[#e8dcc2] transition-colors hover:border-[#e3b652] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652]"
                >
                  <Pause className="h-4 w-4" />
                </button>
              </div>

              <StockholmMinimap
                hud={hud}
                onSelectAddress={(id) => engineRef.current?.selectTargetById(id)}
              />

              {/* Audited Diegetic Route Ledger Popup */}
              {showManifest && (
                <div className="pointer-events-auto max-h-68 w-60 overflow-y-auto rounded-md border border-[#c8a96e]/40 bg-[#101c28]/96 p-4 text-xs shadow-2xl">
                  <div className="mb-3 flex items-center justify-between border-b border-[#c8a96e]/25 pb-2">
                    <span className="font-display text-sm font-bold text-[#f5efe2]">Dispatch Ledger</span>
                    <button
                      type="button"
                      onClick={() => setShowManifest(false)}
                      aria-label="Close Ledger"
                      className={closeBtnClass}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {hud.addresses.map((a) => {
                      const isTarget = hud.activeTarget?.id === a.id;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          disabled={a.delivered}
                          onClick={() => engineRef.current?.selectTargetById(a.id)}
                          className={`flex h-8 w-full items-center justify-between rounded px-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] ${
                            a.delivered
                              ? 'text-slate-500 line-through'
                              : isTarget
                                ? 'bg-[#163854] text-[#f5efe2]'
                                : 'text-[#cfd9e3] hover:bg-white/10'
                          }`}
                        >
                          <span className="truncate pr-2">
                            {a.streetName}
                            {a.isInterior ? ' (Indoor)' : ''}
                          </span>
                          <span className="shrink-0 font-mono-tabular text-[10px] font-semibold text-[#e3b652]">
                            {a.delivered ? 'OK' : a.mailType === 'package' ? 'PKG' : 'LTR'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM CENTER: Toast, Contextual Stamp Prompt & Collapsible Diegetic Dock */}
          <div className="flex flex-col items-center gap-2">
            {hud.toastMessage && (
              <div className="rounded-md border border-[#c8a96e]/45 bg-[#101c28]/94 px-4 py-1.5 text-xs font-medium text-[#f5e7c4] shadow-lg">
                {hud.toastMessage}
              </div>
            )}

            {hud.nearbyPrompt && (
              <button
                type="button"
                onClick={() => {
                  if (hud.nearbyActionKind === 'enter_vehicle' || hud.nearbyActionKind === 'exit_vehicle') {
                    engineRef.current?.triggerVehicleToggle();
                  } else {
                    engineRef.current?.triggerPrimaryAction();
                  }
                }}
                className="pointer-events-auto h-10 rounded-md border border-[#f5d27a] bg-[#e3b652] px-5 font-display text-sm font-bold text-[#0c1824] shadow-lg transition-colors hover:bg-[#eec86e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
              >
                {hud.nearbyPrompt}
              </button>
            )}

            <div className="pointer-events-auto flex flex-col items-center">
              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-t-md border border-b-0 border-[#c8a96e]/35 bg-[#101c28]/92 px-3 text-[11px] font-medium text-[#e8dcc2] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652]"
              >
                {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                <span>{dockCollapsed ? 'Show Dispatch Bar (H)' : 'Hide Dispatch Bar (H)'}</span>
              </button>

              {!dockCollapsed && (
                <div className="flex flex-wrap items-center justify-center gap-4 rounded-md border border-[#c8a96e]/35 bg-[#101c28]/94 px-4 py-2.5 text-xs text-[#f5efe2] shadow-xl">
                  <div className="flex items-center gap-2">
                    <VehicleIcon className="h-4 w-4 text-[#e3b652]" />
                    <span className="font-semibold">{hud.vehicleLabel}</span>
                    {hud.vehicle !== 'foot' && (
                      <span className="font-mono-tabular text-sky-300">{hud.speedKmh} km/h</span>
                    )}
                    {hud.vehicle === 'foot' && hud.isDashing && (
                      <span className="font-semibold text-[#f5c451]">Sprint</span>
                    )}
                  </div>

                  <span className="text-[#c8a96e]/35" aria-hidden="true">|</span>

                  {hud.activeTarget ? (
                    <div className="flex items-center gap-2">
                      <Compass
                        className="h-4 w-4 text-[#e3b652]"
                        style={{
                          transform: `rotate(${hud.targetBearingDeg}deg)`,
                        }}
                      />
                      <div>
                        <span className="font-semibold text-white">{hud.activeTarget.streetName}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="text-[#cfd9e3]">{hud.activeTarget.buildingName}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="font-mono-tabular text-[#e3b652]">{hud.targetDistanceM}m</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => engineRef.current?.cycleTarget()}
                        className="ml-1 h-7 rounded border border-[#c8a96e]/35 bg-[#152534] px-2.5 text-[11px] font-semibold text-[#e8dcc2] transition-colors hover:border-[#e3b652] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652]"
                      >
                        Next Stop (Tab)
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-emerald-300">
                      <MapPin className="h-4 w-4" />
                      <span>All stops stamped</span>
                    </div>
                  )}

                  <span className="hidden text-[#c8a96e]/35 md:inline" aria-hidden="true">|</span>

                  <span className="hidden text-[11px] text-[#b9c6d4] md:inline">
                    WASD Move · Shift Dash · E Stamp · F Vehicle · B Bell/Horn
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AUDITED PAUSE MODAL */}
      {hud.phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#091520]/82 p-6">
          <div className="w-full max-w-md rounded-lg border border-[#c8a96e]/40 bg-[#101c28] p-6 text-[#f5efe2] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#c8a96e]/25 pb-4">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#e3b652] uppercase">
                  Dispatch Hold
                </p>
                <h2 className="font-display text-2xl font-bold text-white">Shift Paused</h2>
                <p className="mt-1 text-sm text-[#cfd9e3]">
                  {hud.districtName} · {hud.deliveriesDone} of {hud.deliveriesTotal} stops delivered
                </p>
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('playing')}
                aria-label="Resume Shift"
                className={closeBtnClass}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center justify-between rounded-md border border-[#c8a96e]/25 bg-[#152534] px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-[#e8dcc2]">Rendering Quality Preset</span>
              <div className="flex gap-1.5">
                {(['low', 'ultra'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => engineRef.current?.setQuality(preset)}
                    className={`h-8 rounded px-3 font-semibold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] ${
                      hud.quality === preset
                        ? 'bg-[#e3b652] text-[#0c1824]'
                        : 'bg-[#0e1b27] text-[#b9c6d4] hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('playing')}
                className="flex h-10 items-center justify-center gap-2 rounded-md bg-[#e3b652] px-4 font-display text-sm font-bold text-[#0c1824] transition-colors hover:bg-[#eec86e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume Shift
              </button>
              <button
                type="button"
                onClick={() => handleStart(hud.district)}
                className="flex h-10 items-center justify-center gap-2 rounded-md border border-[#c8a96e]/35 bg-[#152534] px-4 text-sm font-medium text-[#f5efe2] transition-colors hover:border-[#e3b652] hover:bg-[#1c3145] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" />
                Restart Current District
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('title')}
                className="h-10 rounded-md border border-[#c8a96e]/20 px-4 text-sm font-medium text-[#cfd9e3] transition-colors hover:border-[#c8a96e]/45 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] active:scale-[0.98]"
              >
                Change District / Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AUDITED SHIFT COMPLETE MODAL */}
      {hud.phase === 'shift_complete' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#091520]/84 p-6">
          <div className="w-full max-w-lg rounded-lg border border-[#e3b652]/45 bg-[#101c28] p-6 text-[#f5efe2] shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#e3b652] uppercase">
                  Dispatch Complete
                </p>
                <h2 className="mt-1 font-display text-3xl font-extrabold text-white">
                  {hud.districtName} Delivered
                </h2>
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('title')}
                aria-label="Close Summary"
                className={closeBtnClass}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-sm text-[#cfd9e3]">
              Every letter and parcel on your route reached its recipient across Stockholm.
            </p>

            <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#c8a96e]/25 py-4 text-center">
              <div>
                <div className="text-xs text-[#b9c6d4]">Stamped Stops</div>
                <div className="font-mono-tabular mt-1 text-xl font-bold text-white">
                  {hud.deliveriesDone}/{hud.deliveriesTotal}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#b9c6d4]">Shift Time</div>
                <div className="font-mono-tabular mt-1 text-xl font-bold text-sky-300">
                  {formatTime(hud.elapsedSeconds)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#b9c6d4]">Postage Earned</div>
                <div className="font-mono-tabular mt-1 text-xl font-bold text-[#e3b652]">
                  {hud.score} kr
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => handleStart(hud.district)}
                className="h-10 flex-1 rounded-md bg-[#e3b652] px-4 font-display text-sm font-bold text-[#0c1824] transition-colors hover:bg-[#eec86e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
              >
                Replay District
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('title')}
                className="h-10 flex-1 rounded-md border border-[#c8a96e]/35 bg-[#152534] px-4 text-sm font-semibold text-[#f5efe2] transition-colors hover:border-[#e3b652] hover:bg-[#1c3145] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e3b652] active:scale-[0.98]"
              >
                Choose Another Area
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
