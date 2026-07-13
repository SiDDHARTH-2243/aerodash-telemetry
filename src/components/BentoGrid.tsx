"use client";

import React, { useState, useCallback, useEffect, useRef, memo, type MouseEvent as ReactMouseEvent, type RefObject } from "react";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import { Radar } from "lucide-react";
import { useTelemetryStream } from "../hooks/useTelemetryStream";
import { Sparkline } from "./Sparkline";

/* ─────────────────────────────────────────────────────────────────────
   CONSTANTS
   ───────────────────────────────────────────────────────────────────── */
const springTransition = { type: "spring" as const, stiffness: 400, damping: 25 };
const tapScale = { scale: 0.96 };
const cardTapScale = { scale: 0.98 };
const cardTapSpring = { type: "spring" as const, stiffness: 500, damping: 28 };

/* ─────────────────────────────────────────────────────────────────────
   SPOTLIGHT CARD
   Each card tracks its OWN mouse position via onMouseMove using
   getBoundingClientRect() subtraction. The glow overlay is driven
   by CSS custom properties set on the element itself.
   ───────────────────────────────────────────────────────────────────── */
function SpotlightCard({
  children,
  className = "",
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const [coords, setCoords] = useState({ x: -1000, y: -1000 });
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseMove = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setCoords({ x, y });
  }, []);

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => { setIsHovered(false); setCoords({ x: -1000, y: -1000 }); }}
    >
      {/* Spotlight glow overlay — absolutely positioned, pointer-events-none */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "inherit",
          pointerEvents: "none",
          zIndex: 1,
          opacity: isHovered ? 1 : 0,
          transition: "opacity 0.3s ease",
          background: `radial-gradient(
            320px circle at ${coords.x}px ${coords.y}px,
            rgba(255, 69, 0, 0.12),
            transparent 60%
          )`,
        }}
      />
      {/* Sharp 1px border glow — uses a brighter, tighter gradient */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "inherit",
          pointerEvents: "none",
          zIndex: 1,
          opacity: isHovered ? 1 : 0,
          transition: "opacity 0.3s ease",
          border: "1px solid transparent",
          background: `radial-gradient(
            200px circle at ${coords.x}px ${coords.y}px,
            rgba(255, 69, 0, 0.45),
            transparent 70%
          ) border-box`,
          WebkitMask:
            "linear-gradient(#fff 0 0) padding-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      />
      {/* Card content — rendered above glow layers */}
      <div style={{ position: "relative", zIndex: 2, height: "100%" }}>
        {children}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
   ATTITUDE INDICATOR — Custom SVG artificial horizon (HUD style)
   Roll rotates the horizon around center; pitch translates it vertically.
   Crosshair + roll pointer stay locked to the frame.
   Pitch/roll are lerped toward target values via requestAnimationFrame,
   with imperative setAttribute writes so React never clobbers the tween.
   ───────────────────────────────────────────────────────────────────── */
const HUD_ORANGE = "#FF4500";
const PX_PER_DEG = 2;
const LERP_FACTOR = 0.4;            // ~3-4 frames to visually converge
const LERP_EPSILON = 0.01;          // degrees; snap-and-stop threshold

const HorizonChrome = memo(function HorizonChrome({
  horizonRef,
  pointerRef,
}: {
  horizonRef: RefObject<SVGGElement | null>;
  pointerRef: RefObject<SVGGElement | null>;
}) {
  return (
    <svg
      viewBox="0 0 200 200"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <clipPath id="attitude-clip">
          <rect x="0" y="0" width="200" height="200" />
        </clipPath>
      </defs>

      {/* Moving horizon layer — clipped to instrument bounds.
          NOTE: no `transform` in JSX; the rAF loop writes it imperatively. */}
      <g clipPath="url(#attitude-clip)">
        <g ref={horizonRef}>
          <line x1="-200" y1="100" x2="400" y2="100" stroke={HUD_ORANGE} strokeWidth="1.5" />
          {[-30, -20, -10, 10, 20, 30].map((deg) => {
            const y = 100 - deg * PX_PER_DEG;
            const half = Math.abs(deg) === 10 ? 12 : Math.abs(deg) === 20 ? 20 : 28;
            return (
              <g key={deg}>
                <line
                  x1={100 - half}
                  y1={y}
                  x2={100 + half}
                  y2={y}
                  stroke={HUD_ORANGE}
                  strokeWidth="1"
                />
                <text x={100 - half - 6} y={y + 3} textAnchor="end" fontSize="7" fontFamily="monospace" fill={HUD_ORANGE}>
                  {Math.abs(deg)}
                </text>
                <text x={100 + half + 6} y={y + 3} textAnchor="start" fontSize="7" fontFamily="monospace" fill={HUD_ORANGE}>
                  {Math.abs(deg)}
                </text>
              </g>
            );
          })}
        </g>
      </g>

      {/* Roll scale arc — ticks at 0/±30/±60, static */}
      <g stroke={HUD_ORANGE} strokeWidth="1" fill="none">
        <path d="M 40 60 A 65 65 0 0 1 160 60" />
        {[-60, -30, 0, 30, 60].map((deg) => {
          const rad = ((deg - 90) * Math.PI) / 180;
          const r1 = 65;
          const r2 = deg === 0 ? 58 : 60;
          const x1 = 100 + r1 * Math.cos(rad);
          const y1 = 100 + r1 * Math.sin(rad);
          const x2 = 100 + r2 * Math.cos(rad);
          const y2 = 100 + r2 * Math.sin(rad);
          return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </g>

      {/* Roll pointer — rAF-driven, same lerped roll value */}
      <g ref={pointerRef}>
        <polygon points="100,38 96,32 104,32" fill={HUD_ORANGE} />
      </g>

      {/* Fixed boresight / crosshair — locked to the frame */}
      <g stroke={HUD_ORANGE} strokeWidth="1.5" fill="none" strokeLinecap="round">
        <circle cx="100" cy="100" r="1.5" fill={HUD_ORANGE} />
        <path d="M 60 100 L 78 100 L 82 104" />
        <path d="M 140 100 L 122 100 L 118 104" />
        <line x1="100" y1="88" x2="100" y2="94" />
      </g>

      {/* Frame corners — subtle HUD reticle */}
      <g stroke={HUD_ORANGE} strokeWidth="1" fill="none" opacity="0.5">
        <path d="M 8 20 L 8 8 L 20 8" />
        <path d="M 180 8 L 192 8 L 192 20" />
        <path d="M 192 180 L 192 192 L 180 192" />
        <path d="M 20 192 L 8 192 L 8 180" />
      </g>
    </svg>
  );
});

function AttitudeIndicator({ pitch, roll }: { pitch: number; roll: number }) {
  const horizonRef = useRef<SVGGElement | null>(null);
  const pointerRef = useRef<SVGGElement | null>(null);
  const currentRef = useRef({ pitch, roll });
  const targetRef = useRef({ pitch, roll });
  const rafRef = useRef<number | null>(null);

  const applyTransform = (p: number, r: number) => {
    const h = horizonRef.current;
    if (h) h.setAttribute("transform", `rotate(${-r} 100 100) translate(0 ${p * PX_PER_DEG})`);
    const pt = pointerRef.current;
    if (pt) pt.setAttribute("transform", `rotate(${-r} 100 100)`);
  };

  // Mount: paint initial orientation and set up unmount cleanup.
  useEffect(() => {
    applyTransform(currentRef.current.pitch, currentRef.current.roll);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  // New packet → update target, start rAF tween if idle.
  useEffect(() => {
    targetRef.current = { pitch, roll };
    if (rafRef.current !== null) return;

    const tick = () => {
      const cur = currentRef.current;
      const tgt = targetRef.current;
      const dp = tgt.pitch - cur.pitch;
      const dr = tgt.roll - cur.roll;

      if (Math.abs(dp) < LERP_EPSILON && Math.abs(dr) < LERP_EPSILON) {
        currentRef.current = { pitch: tgt.pitch, roll: tgt.roll };
        applyTransform(tgt.pitch, tgt.roll);
        rafRef.current = null;
        return;
      }

      const nextP = cur.pitch + dp * LERP_FACTOR;
      const nextR = cur.roll + dr * LERP_FACTOR;
      currentRef.current = { pitch: nextP, roll: nextR };
      applyTransform(nextP, nextR);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [pitch, roll]);

  return (
    <div className="absolute inset-0 overflow-hidden rounded-2xl bg-black">
      <HorizonChrome horizonRef={horizonRef} pointerRef={pointerRef} />
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────
   BENTO GRID
   ───────────────────────────────────────────────────────────────────── */
/* ─────────────────────────────────────────────────────────────────────
   MOCK DATA
   ───────────────────────────────────────────────────────────────────── */
const MOCK_NOTIFICATIONS = [
  { id: 1, icon: "⚡", title: "Drone 02: Battery Low", subtitle: "Cell voltage below 3.5V threshold", time: "2m ago", unread: true },
  { id: 2, icon: "✅", title: "Mission Alpha: Completed", subtitle: "All waypoints reached successfully", time: "8m ago", unread: true },
  { id: 3, icon: "⚠️", title: "Swarm A-03: Signal Weak", subtitle: "RSSI dropped below -80 dBm", time: "14m ago", unread: false },
  { id: 4, icon: "🛰️", title: "GPS: Satellite Lock Lost", subtitle: "RTK float — repositioning", time: "22m ago", unread: false },
  { id: 5, icon: "🔄", title: "Firmware v2.4.1 Available", subtitle: "Critical stability patch for A-01", time: "1h ago", unread: false },
];

const PROFILE_MENU_ITEMS = [
  { label: "Pilot Settings", icon: "⚙️" },
  { label: "FTA Control Config", icon: "🎛️" },
  { label: "Mission History", icon: "📋" },
  { label: "Log Out", icon: "🚪", danger: true },
];

const COMMAND_SHORTCUTS = [
  { key: "/", label: "Filter drones by status" },
  { key: "S", label: "Sort by battery level" },
  { key: "M", label: "Show active missions" },
  { key: "A", label: "Swarm overview" },
  { key: "G", label: "GPS diagnostics" },
  { key: "Esc", label: "Close palette" },
];

/* ─────────────────────────────────────────────────────────────────────
   DROPDOWN ANIMATION VARIANTS
   ───────────────────────────────────────────────────────────────────── */
const dropdownVariants = {
  hidden: { opacity: 0, y: -10, scale: 0.95 },
  visible: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -10, scale: 0.95 },
};

const commandPaletteVariants = {
  hidden: { opacity: 0, scale: 0.92, y: 20 },
  visible: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.92, y: 20 },
};

export default function BentoGrid() {
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const telemetry = useTelemetryStream();

  /* ── Interactive Header State ── */
  const [searchActive, setSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const notificationRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  /* ── Close dropdowns on outside click ── */
  useEffect(() => {
    function handleClickOutside(e: globalThis.MouseEvent) {
      if (notificationRef.current && !notificationRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  /* ── Global keyboard shortcut: "/" opens command palette, Esc closes ── */
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "/" && !searchActive && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        setSearchActive(true);
        setTimeout(() => searchInputRef.current?.focus(), 100);
      }
      if (e.key === "Escape") {
        setSearchActive(false);
        setNotificationsOpen(false);
        setProfileOpen(false);
        searchInputRef.current?.blur();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [searchActive]);

  return (
    <LayoutGroup>
      {/* ── Global grid styles (original Stitch layout, untouched) ── */}
      <style>{`
        .bento-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 1rem;
          grid-auto-rows: minmax(200px, auto);
        }
        @media (max-width: 1024px) {
          .bento-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 640px) {
          .bento-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      {/* ═══════════════ TOP NAV — Interactive Header ═══════════════ */}
      <header className="fixed top-0 left-0 w-full z-50 flex justify-between items-center px-8 h-16 bg-background/90 backdrop-blur-sm border-b border-border">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xl font-bold tracking-wider text-primary">
            <Radar className="w-5 h-5 text-orange-500" />
            AERODASH v1.0
          </div>
        </div>
        <div className="flex items-center gap-6">

          {/* ── Search Bar with Layout Animation ── */}
          <motion.div
            className="hidden md:flex items-center bg-surface border border-border rounded-lg text-on-surface-variant cursor-text overflow-hidden"
            animate={{ width: searchActive ? 320 : 220 }}
            transition={springTransition}
            onClick={() => {
              setSearchActive(true);
              setTimeout(() => searchInputRef.current?.focus(), 50);
            }}
          >
            <div className="flex items-center px-3 py-1.5 w-full">
              <svg className="w-4 h-4 mr-2 flex-shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchActive(true)}
                placeholder="Search telemetry..."
                className="bg-transparent text-xs text-primary placeholder-on-surface-variant outline-none w-full"
              />
              <AnimatePresence>
                {!searchActive && (
                  <motion.kbd
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="ml-2 flex-shrink-0 text-[10px] font-mono text-on-surface-variant bg-background/50 border border-border rounded px-1.5 py-0.5"
                  >
                    /
                  </motion.kbd>
                )}
              </AnimatePresence>
            </div>
          </motion.div>

          <div className="flex items-center gap-4 text-on-surface-variant">
            {/* ── Settings Button (unchanged) ── */}
            <motion.button whileTap={tapScale} transition={springTransition} className="hover:text-aerospace-orange transition-colors duration-200">
              <svg className="w-5 h-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </motion.button>

            {/* ── Notification Bell with Badge & Dropdown ── */}
            <div ref={notificationRef} className="relative">
              <motion.button
                whileTap={tapScale}
                transition={springTransition}
                onClick={() => { setNotificationsOpen((p) => !p); setProfileOpen(false); }}
                className={`hover:text-aerospace-orange transition-colors duration-200 relative ${
                  notificationsOpen ? "text-aerospace-orange" : ""
                }`}
              >
                <svg className="w-5 h-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                {/* Pulsing notification badge */}
                <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-aerospace-orange opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-aerospace-orange shadow-[0_0_6px_rgba(255,69,0,0.8)]" />
                </span>
              </motion.button>

              {/* Notification Dropdown */}
              <AnimatePresence>
                {notificationsOpen && (
                  <motion.div
                    variants={dropdownVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    transition={{ type: "spring", stiffness: 400, damping: 25 }}
                    className="absolute right-0 top-full mt-3 w-80 bg-surface border border-border rounded-xl shadow-2xl shadow-black/40 overflow-hidden"
                    style={{ transformOrigin: "top right" }}
                  >
                    <div className="px-4 py-3 border-b border-border flex justify-between items-center">
                      <span className="text-xs font-semibold text-primary uppercase tracking-widest">Notifications</span>
                      <span className="text-[10px] font-mono text-aerospace-orange bg-aerospace-orange/10 border border-aerospace-orange/20 px-2 py-0.5 rounded">
                        {MOCK_NOTIFICATIONS.filter((n) => n.unread).length} New
                      </span>
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                      {MOCK_NOTIFICATIONS.map((notif, idx) => (
                        <motion.div
                          key={notif.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.04, ...springTransition }}
                          className={`flex items-start gap-3 px-4 py-3 hover:bg-background/50 cursor-pointer transition-colors border-b border-border/50 last:border-b-0 ${
                            notif.unread ? "bg-aerospace-orange/[0.03]" : ""
                          }`}
                        >
                          <span className="text-base mt-0.5 flex-shrink-0">{notif.icon}</span>
                          <div className="flex-1 min-w-0">
                            <p className={`text-xs truncate ${notif.unread ? "text-primary font-medium" : "text-on-surface-variant"}`}>
                              {notif.title}
                            </p>
                            <p className="text-[10px] text-on-surface-variant mt-0.5 truncate">{notif.subtitle}</p>
                          </div>
                          <span className="text-[9px] font-mono text-on-surface-variant flex-shrink-0 mt-0.5">{notif.time}</span>
                          {notif.unread && (
                            <div className="w-1.5 h-1.5 rounded-full bg-aerospace-orange flex-shrink-0 mt-1.5" />
                          )}
                        </motion.div>
                      ))}
                    </div>
                    <div className="px-4 py-2.5 border-t border-border">
                      <button className="w-full text-[10px] text-aerospace-orange hover:text-primary font-mono uppercase tracking-wider transition-colors text-center">
                        View All Alerts →
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* ── User Profile Avatar & Dropdown ── */}
            <div ref={profileRef} className="relative">
              <motion.button
                whileTap={tapScale}
                transition={springTransition}
                onClick={() => { setProfileOpen((p) => !p); setNotificationsOpen(false); }}
                className={`hover:text-aerospace-orange transition-colors duration-200 relative ${
                  profileOpen ? "text-aerospace-orange" : ""
                }`}
              >
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-aerospace-orange/30 to-aerospace-orange/10 border border-aerospace-orange/30 flex items-center justify-center">
                  <svg className="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                </div>
              </motion.button>

              {/* Profile Dropdown */}
              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    variants={dropdownVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    transition={{ type: "spring", stiffness: 500, damping: 28 }}
                    className="absolute right-0 top-full mt-3 w-56 bg-surface border border-border rounded-xl shadow-2xl shadow-black/40 overflow-hidden"
                    style={{ transformOrigin: "top right" }}
                  >
                    {/* User Info */}
                    <div className="px-4 py-3 border-b border-border">
                      <p className="text-xs text-primary font-medium">Pilot Siddharth</p>
                      <p className="text-[10px] text-on-surface-variant font-mono mt-0.5">FTA — Ground Control</p>
                    </div>
                    {/* Menu Items */}
                    <div className="py-1">
                      {PROFILE_MENU_ITEMS.map((item, idx) => (
                        <motion.button
                          key={item.label}
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.04, ...springTransition }}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 text-xs transition-colors ${
                            item.danger
                              ? "text-red-400 hover:bg-red-400/10 mt-1 border-t border-border"
                              : "text-on-surface-variant hover:text-primary hover:bg-background/50"
                          }`}
                        >
                          <span className="text-sm">{item.icon}</span>
                          {item.label}
                        </motion.button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

          </div>
        </div>
      </header>

      {/* ═══════════════ COMMAND PALETTE OVERLAY ═══════════════ */}
      <AnimatePresence>
        {searchActive && (
          <>
            {/* Backdrop */}
            <motion.div
              key="cmd-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 z-[200] bg-black/50 backdrop-blur-sm"
              onClick={() => setSearchActive(false)}
            />
            {/* Palette */}
            <div className="fixed inset-0 z-[210] flex items-start justify-center pt-24 pointer-events-none">
              <motion.div
                key="cmd-palette"
                variants={commandPaletteVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={{ type: "spring", stiffness: 400, damping: 28 }}
                className="w-full max-w-lg bg-surface border border-border rounded-2xl shadow-2xl shadow-black/50 overflow-hidden pointer-events-auto"
              >
                {/* Palette Search Row */}
                <div className="flex items-center gap-3 px-5 py-4 border-b border-border">
                  <svg className="w-5 h-5 text-aerospace-orange flex-shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <input
                    autoFocus
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search drones, missions, telemetry..."
                    className="bg-transparent text-sm text-primary placeholder-on-surface-variant outline-none w-full"
                  />
                  <kbd className="flex-shrink-0 text-[10px] font-mono text-on-surface-variant bg-background/50 border border-border rounded px-1.5 py-0.5">Esc</kbd>
                </div>
                {/* Shortcut Commands */}
                <div className="px-5 py-3">
                  <p className="text-[10px] text-on-surface-variant font-mono uppercase tracking-widest mb-3">Quick Commands</p>
                  <div className="space-y-1">
                    {COMMAND_SHORTCUTS.map((cmd, idx) => (
                      <motion.div
                        key={cmd.key}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.03, ...springTransition }}
                        className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-background/50 cursor-pointer transition-colors group"
                      >
                        <kbd className="w-7 h-6 flex items-center justify-center text-[10px] font-mono text-aerospace-orange bg-aerospace-orange/10 border border-aerospace-orange/20 rounded">
                          {cmd.key}
                        </kbd>
                        <span className="text-xs text-on-surface-variant group-hover:text-primary transition-colors">{cmd.label}</span>
                      </motion.div>
                    ))}
                  </div>
                </div>
                {/* Footer */}
                <div className="px-5 py-2.5 border-t border-border flex items-center gap-4">
                  <span className="text-[9px] text-on-surface-variant font-mono">Press <kbd className="text-aerospace-orange">/</kbd> anywhere to open</span>
                  <span className="text-[9px] text-on-surface-variant font-mono ml-auto">↵ to select</span>
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>

      {/* ═══════════════ MAIN CONTENT ═══════════════ */}
      <main className="w-full max-w-7xl mx-auto px-4 md:px-8 pt-20 pb-12 min-h-screen antialiased">
        <div className="mb-8 flex justify-between items-end">
          <div>
            <h2 className="text-3xl font-semibold text-primary mb-2">Mission Telemetry</h2>
            <div className="flex items-center gap-3">
              <p className="text-sm text-on-surface-variant">Real-time diagnostics and swarm status.</p>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-orange-500/10 text-orange-500 border border-orange-500/20 uppercase tracking-widest">Tech Preview</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {(() => {
              const isOpen = telemetry.status === "open";
              const isReconnecting = telemetry.status === "reconnecting" || telemetry.status === "connecting";
              const dot = isOpen
                ? "bg-aerospace-orange animate-pulse"
                : isReconnecting
                ? "bg-yellow-500 animate-pulse"
                : "bg-red-500";
              const text = isOpen
                ? "text-aerospace-orange"
                : isReconnecting
                ? "text-yellow-500"
                : "text-red-500";
              const label = isOpen
                ? "Live Connect"
                : telemetry.status === "connecting"
                ? "Connecting…"
                : telemetry.status === "reconnecting"
                ? "Reconnecting…"
                : "Link Lost";
              return (
                <>
                  <div className={`w-2 h-2 rounded-full ${dot}`} />
                  <motion.span
                    key={telemetry.status}
                    initial={{ opacity: 0.4 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.25 }}
                    className={`text-xs font-mono uppercase tracking-widest ${text}`}
                  >
                    {label}
                  </motion.span>
                </>
              );
            })()}
          </div>
        </div>

        {/* ═══════ BENTO GRID ═══════ */}
        <div className="bento-grid">

          {/* ─── Card 1: Hero — Mission Map & Status (col-span-2 row-span-2) ─── */}
          <SpotlightCard className="col-span-1 md:col-span-2 row-span-2 bg-surface border border-border rounded-2xl group">
            <div className="p-6 flex flex-col h-full relative">
              <div
                className="absolute inset-0 opacity-5"
                style={{
                  backgroundImage: "linear-gradient(#2A2A2A 1px, transparent 1px), linear-gradient(90deg, #2A2A2A 1px, transparent 1px)",
                  backgroundSize: "20px 20px",
                }}
              />
              <div className="relative z-10 flex justify-between items-start mb-4">
                <h3 className="text-xs text-on-surface-variant font-semibold uppercase tracking-widest flex items-center gap-2">
                  <svg className="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
                  Mission Map &amp; Status
                </h3>
                <span className="bg-aerospace-orange/10 text-aerospace-orange border border-aerospace-orange/20 px-2 py-0.5 rounded text-[10px] uppercase font-mono tracking-wider">Active</span>
              </div>
              <div className="relative z-10 flex-1 flex flex-col mt-4">
                <div className="flex-1 bg-background/50 border border-border rounded-xl flex items-center justify-center mb-6 overflow-hidden relative">
                  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#2A2A2A]/40 to-transparent" />
                  {/* Drone radar beacon — ping ripple + solid dot */}
                  <div className="absolute" style={{ top: "40%", left: "50%" }}>
                    <div className="absolute inset-0 w-3 h-3 bg-aerospace-orange/60 rounded-full animate-ping" />
                    <div className="absolute inset-0 w-5 h-5 -m-1 bg-aerospace-orange/20 rounded-full animate-ping" style={{ animationDelay: '0.4s', animationDuration: '1.8s' }} />
                    <div className="relative w-3 h-3 bg-aerospace-orange rounded-full shadow-[0_0_15px_rgba(255,69,0,0.8)]" />
                  </div>
                  <div className="w-2 h-2 bg-white/50 rounded-full absolute" style={{ top: "60%", left: "30%" }} />
                  <div className="w-2 h-2 bg-white/50 rounded-full absolute" style={{ top: "30%", left: "70%" }} />
                  <svg className="w-8 h-8 text-border/50" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/></svg>
                </div>
                <div className="grid grid-cols-2 gap-4 border-t border-border pt-4">
                  <div>
                    <p className="text-[10px] text-on-surface-variant font-mono uppercase mb-1">Current Altitude</p>
                    <p className="text-lg text-primary font-mono tabular-nums">{telemetry.altitude.toFixed(1)} ft</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-on-surface-variant font-mono uppercase mb-1">Ground Speed</p>
                    <p className="text-lg text-primary font-mono tabular-nums">{telemetry.speed.toFixed(1)} knots</p>
                  </div>
                </div>
              </div>
            </div>
          </SpotlightCard>

          {/* ─── Card 2: Battery Status (layoutId — expands to modal) ─── */}
          <SpotlightCard
            className="col-span-1 bg-surface border border-border rounded-2xl cursor-pointer"
            onClick={() => setActiveCardId("battery")}
          >
            <motion.div
              whileTap={cardTapScale}
              transition={cardTapSpring}
              style={{ height: "100%" }}
            >
            <motion.div
              layoutId="battery-card"
              transition={springTransition}
              className="p-6 flex flex-col justify-between h-full"
            >
              <div className="flex justify-between items-start">
                <h3 className="text-xs text-on-surface-variant font-semibold uppercase tracking-widest flex items-center gap-2">
                  <svg className="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="6" width="18" height="12" rx="2" ry="2"/><line x1="23" y1="13" x2="23" y2="11"/><line x1="11" y1="9" x2="11" y2="15"/><line x1="8" y1="12" x2="14" y2="12"/></svg>
                  Battery Status
                </h3>
              </div>
              <div className="mt-auto">
                <div className="flex items-baseline gap-2 mb-4">
                  <span className="text-4xl font-semibold text-primary font-mono tracking-tight text-aerospace-orange">84</span>
                  <span className="text-xl text-on-surface-variant">%</span>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-on-surface-variant font-mono uppercase">Discharge</span>
                    <span className="text-xs text-primary font-mono tabular-nums">{telemetry.discharge.toFixed(2)} A/s</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-on-surface-variant font-mono uppercase">Time Left</span>
                    <span className="text-xs text-primary font-mono">42m 15s</span>
                  </div>
                </div>
              </div>
            </motion.div>
            </motion.div>{/* end cardTap wrapper */}
          </SpotlightCard>

          {/* ─── Card 3: Avionics Attitude Indicator ─── */}
          <SpotlightCard className="col-span-1 bg-surface border border-border rounded-2xl">
            <div className="relative h-full">
              <AttitudeIndicator pitch={telemetry.pitch} roll={telemetry.roll} />
              <div className="relative z-10 p-6 flex flex-col justify-between h-full pointer-events-none">
                <div className="flex justify-between items-start">
                  <h3 className="text-xs text-aerospace-orange font-semibold uppercase tracking-widest flex items-center gap-2 mix-blend-normal">
                    <svg className="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h20"/><path d="M12 2 L15 12 L12 22 L9 12 Z"/></svg>
                    Attitude
                  </h3>
                  <span className="text-[9px] text-aerospace-orange/80 font-mono uppercase tracking-wider">ADI</span>
                </div>
                <div className="mt-auto flex justify-between items-end font-mono">
                  <div>
                    <p className="text-[9px] text-aerospace-orange/60 uppercase tracking-wide">Pitch</p>
                    <p className="text-sm text-aerospace-orange tabular-nums">{telemetry.pitch >= 0 ? "+" : "−"}{Math.abs(telemetry.pitch).toFixed(1)}°</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[9px] text-aerospace-orange/60 uppercase tracking-wide">Roll</p>
                    <p className="text-sm text-aerospace-orange tabular-nums">{telemetry.roll >= 0 ? "+" : "−"}{Math.abs(telemetry.roll).toFixed(1)}°</p>
                  </div>
                </div>
              </div>
            </div>
          </SpotlightCard>

          {/* ─── Card 4: Active Swarm (col-span-2) ─── */}
          <SpotlightCard className="col-span-1 md:col-span-2 bg-surface border border-border rounded-2xl">
            <div className="p-6 flex flex-col h-full">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-xs text-on-surface-variant font-semibold uppercase tracking-widest flex items-center gap-2">
                  <svg className="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>
                  Active Swarm
                </h3>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-semibold text-primary font-mono">4</span>
                  <span className="text-xs text-on-surface-variant uppercase">Units Online</span>
                </div>
              </div>
              <div className="mt-auto flex gap-2">
                {([
                  { unit: "A-01", label: "ALT", data: telemetry.history.altitude, value: telemetry.altitude, fmt: (v: number) => `${v.toFixed(0)}ft` },
                  { unit: "A-02", label: "SPD", data: telemetry.history.speed, value: telemetry.speed, fmt: (v: number) => `${v.toFixed(1)}kn` },
                  { unit: "A-03", label: "DIS", data: telemetry.history.discharge, value: telemetry.discharge, fmt: (v: number) => `${v.toFixed(2)}A` },
                  { unit: "A-04", label: "ROL", data: telemetry.history.roll, value: telemetry.roll, fmt: (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}°` },
                ] as const).map(({ unit, label, data, value, fmt }) => (
                  <motion.div
                    key={unit}
                    whileTap={tapScale}
                    transition={springTransition}
                    className="flex-1 bg-background/50 border border-border rounded-lg p-3 flex flex-col hover:border-aerospace-orange/50 transition-colors cursor-pointer overflow-hidden"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1.5">
                        <div className="w-1.5 h-1.5 rounded-full bg-aerospace-orange" />
                        <span className="text-[10px] text-primary font-mono">{unit}</span>
                      </div>
                      <span className="text-[8px] text-on-surface-variant font-mono">{label}</span>
                    </div>
                    <div className="h-6 -mx-1">
                      <Sparkline data={data} height={24} width={100} strokeWidth={1.25} />
                    </div>
                    <span className="text-[9px] text-aerospace-orange font-mono tabular-nums mt-1 text-right">{fmt(value)}</span>
                  </motion.div>
                ))}
              </div>
            </div>
          </SpotlightCard>

          {/* ─── Card 5: Recent Flight Logs (col-span-4) ─── */}
          <SpotlightCard className="col-span-1 md:col-span-4 bg-surface border border-border rounded-2xl">
            <div className="p-6 flex flex-col h-full">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-xs text-on-surface-variant font-semibold uppercase tracking-widest flex items-center gap-2">
                  <svg className="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="12 8 12 12 14 14"/><circle cx="12" cy="12" r="10"/></svg>
                  Recent Flight Logs
                </h3>
                <motion.button whileTap={tapScale} transition={springTransition} className="text-[10px] text-on-surface-variant hover:text-primary transition-colors uppercase font-mono">
                  View All
                </motion.button>
              </div>
              <div className="flex flex-col md:flex-row gap-3">
                <motion.div whileTap={tapScale} transition={springTransition} className="flex-1 flex items-center gap-3 p-3 bg-background/50 border border-border rounded-lg cursor-pointer">
                  <svg className="w-4 h-4 text-aerospace-orange flex-shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                  <div className="flex flex-col">
                    <span className="text-[10px] text-on-surface-variant font-mono">14:02:45</span>
                    <span className="text-xs text-primary mt-0.5">Waypoint Alpha reached. Altitude locked at 400ft.</span>
                  </div>
                </motion.div>
                <motion.div whileTap={tapScale} transition={springTransition} className="flex-1 flex items-center gap-3 p-3 bg-background/50 border border-border rounded-lg cursor-pointer">
                  <svg className="w-4 h-4 text-yellow-500 flex-shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  <div className="flex flex-col">
                    <span className="text-[10px] text-on-surface-variant font-mono">13:58:12</span>
                    <span className="text-xs text-primary mt-0.5">Minor wind turbulence detected. Gimbal stabilized.</span>
                  </div>
                </motion.div>
                <motion.div whileTap={tapScale} transition={springTransition} className="flex-1 flex items-center gap-3 p-3 bg-background/50 border border-border rounded-lg cursor-pointer">
                  <svg className="w-4 h-4 text-blue-400 flex-shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                  <div className="flex flex-col">
                    <span className="text-[10px] text-on-surface-variant font-mono">13:45:00</span>
                    <span className="text-xs text-primary mt-0.5">Mission &apos;Survey-04&apos; initiated. Takeoff sequence nominal.</span>
                  </div>
                </motion.div>
              </div>
            </div>
          </SpotlightCard>
        </div>

        {/* ═══════════════ FOOTER ═══════════════ */}
        <footer className="mt-16 pt-8 pb-4 border-t border-border flex flex-col items-center justify-center gap-2">
          <div className="flex items-center gap-2 text-xl font-bold tracking-wider text-on-surface-variant">
            <Radar className="w-5 h-5 text-orange-500/70" />
            AERODASH v1.0
          </div>
          <p className="text-xs text-gray-500">© 2026 FUTURETECH AUTOMATION — Crafted with care</p>
        </footer>
      </main>

      {/* ═══════════════════════════════════════════════════════════════════
          SHARED LAYOUT MODAL — Battery Status Detail Overlay
          AnimatePresence wraps the conditional. The modal's motion.div
          shares the EXACT same layoutId="battery-card" as the grid card,
          enabling Framer Motion to interpolate DOM dimensions at 60 FPS.
          ═════════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {activeCardId === "battery" && (
          <>
            {/* Blurred backdrop */}
            <motion.div
              key="battery-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-md"
              onClick={() => setActiveCardId(null)}
            />

            {/* Modal — same layoutId as Card 2's inner motion.div */}
            <div className="fixed inset-0 z-[110] flex items-center justify-center pointer-events-none">
              <motion.div
                key="battery-modal"
                layoutId="battery-card"
                transition={springTransition}
                className="bg-surface border border-border rounded-2xl p-8 w-full max-w-2xl max-h-[85vh] overflow-y-auto pointer-events-auto shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Inner content orchestration — delayed fade after bounding box settles */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.3, delay: 0.15, ease: "easeOut" }}
                >
                {/* Modal Header */}
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-xs text-on-surface-variant font-semibold uppercase tracking-widest flex items-center gap-2">
                    <svg className="w-4 h-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="6" width="18" height="12" rx="2" ry="2"/><line x1="23" y1="13" x2="23" y2="11"/><line x1="11" y1="9" x2="11" y2="15"/><line x1="8" y1="12" x2="14" y2="12"/></svg>
                    Battery Analytics
                  </h3>
                  <motion.button
                    whileTap={tapScale}
                    transition={springTransition}
                    onClick={() => setActiveCardId(null)}
                    className="text-on-surface-variant hover:text-primary transition-colors p-1"
                  >
                    <svg className="w-5 h-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </motion.button>
                </div>

                {/* Primary Metric */}
                <div className="flex items-baseline gap-3 mb-8">
                  <span className="text-6xl font-semibold font-mono tracking-tight text-aerospace-orange">84</span>
                  <span className="text-2xl text-on-surface-variant">%</span>
                  <span className="ml-auto bg-aerospace-orange/10 text-aerospace-orange border border-aerospace-orange/20 px-3 py-1 rounded-full text-[10px] uppercase font-mono tracking-wider">Nominal</span>
                </div>

                {/* Detailed Analytics Grid */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                  {[
                    { label: "Voltage", value: "22.4V", sub: "6S LiPo" },
                    { label: "Current Draw", value: "2.4 A/s", sub: "Steady" },
                    { label: "Time Remaining", value: "42m 15s", sub: "Est. @ load" },
                    { label: "Temperature", value: "38°C", sub: "Safe range" },
                  ].map((item) => (
                    <div key={item.label} className="bg-background/50 border border-border rounded-lg p-4">
                      <p className="text-[10px] text-on-surface-variant font-mono uppercase mb-2">{item.label}</p>
                      <p className="text-lg text-primary font-mono">{item.value}</p>
                      <p className="text-[10px] text-on-surface-variant font-mono mt-1">{item.sub}</p>
                    </div>
                  ))}
                </div>

                {/* Cell Voltage Distribution */}
                <div className="mb-6">
                  <p className="text-[10px] text-on-surface-variant font-mono uppercase mb-3">Cell Voltage Distribution</p>
                  <div className="flex gap-2 items-end h-20">
                    {[3.72, 3.74, 3.73, 3.75, 3.74, 3.73].map((v, i) => (
                      <div key={i} className="flex-1 flex flex-col items-center gap-1">
                        <div
                          className="w-full bg-gradient-to-t from-aerospace-orange/60 to-aerospace-orange rounded-sm"
                          style={{ height: `${((v - 3.5) / 0.7) * 100}%` }}
                        />
                        <span className="text-[9px] text-on-surface-variant font-mono">{v}V</span>
                        <span className="text-[8px] text-on-surface-variant/60 font-mono">C{i + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Health History */}
                <div>
                  <p className="text-[10px] text-on-surface-variant font-mono uppercase mb-3">Health History</p>
                  <div className="space-y-2">
                    {[
                      { time: "14:02", event: "Load spike: 4.2A (waypoint maneuver)", status: "warning" },
                      { time: "13:55", event: "Steady cruise: 2.1A average", status: "nominal" },
                      { time: "13:45", event: "Battery pre-flight check passed", status: "nominal" },
                    ].map((log) => (
                      <div key={log.time} className="flex items-center gap-3 p-2 bg-background/30 border border-border rounded-lg">
                        <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${log.status === "warning" ? "bg-yellow-500" : "bg-aerospace-orange"}`} />
                        <span className="text-[10px] text-on-surface-variant font-mono w-12">{log.time}</span>
                        <span className="text-xs text-primary">{log.event}</span>
                      </div>
                    ))}
                  </div>
                </div>
                </motion.div>{/* end inner content orchestration */}
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </LayoutGroup>
  );
}
