import type { Cover } from "@/lib/api";
import styles from "./CoverArt.module.css";

// Обложки рисуются кодом, пока нет своих иллюстраций.
const motifs: Record<string, React.ReactNode> = {
  frame: (
    <>
      <rect x="90" y="50" width="220" height="230" fill="none" stroke="currentColor" strokeWidth="22" />
      <rect x="120" y="80" width="160" height="170" fill="none" stroke="currentColor" strokeWidth="4" />
      <circle cx="232" cy="124" r="26" fill="currentColor" />
      <path d="M122 248 L180 170 L214 214 L240 190 L278 248Z" fill="currentColor" opacity=".6" />
    </>
  ),
  arch: [0, 1, 2, 3].map((i) => (
    <path
      key={i}
      d={`M${70 + i * 34} 330V${190 + i * 10}a${130 - i * 34} ${130 - i * 34} 0 0 1 ${260 - i * 68} 0V330`}
      fill="none"
      stroke="currentColor"
      strokeWidth="12"
      opacity={1 - i * 0.2}
    />
  )),
  waves: [0, 1, 2, 3, 4].map((i) => (
    <path
      key={i}
      d={`M-20 ${90 + i * 48} C80 ${20 + i * 48} 160 ${170 + i * 48} 260 ${90 + i * 48} S380 ${60 + i * 48} 430 ${100 + i * 48}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="14"
      strokeLinecap="round"
      opacity={0.9 - i * 0.14}
    />
  )),
  rays: Array.from({ length: 11 }, (_, i) => (
    <path key={i} d="M200 170 L188 -120 L212 -120Z" fill="currentColor" opacity=".75" transform={`rotate(${i * 32.7} 200 170)`} />
  )).concat(<circle key="sun" cx="200" cy="170" r="58" fill="currentColor" />),
  dunes: (
    <>
      <circle cx="285" cy="95" r="46" fill="currentColor" />
      <path d="M0 250 Q110 150 220 245 T400 220 V400 H0Z" fill="currentColor" opacity=".55" />
      <path d="M0 305 Q140 215 270 305 T400 295 V400 H0Z" fill="currentColor" opacity=".35" />
    </>
  ),
  circles: [150, 112, 76, 42].map((r, i) => (
    <circle key={r} cx={200 + i * 14} cy={170 - i * 12} r={r} fill="none" stroke="currentColor" strokeWidth="10" opacity={0.35 + i * 0.2} />
  )),
  lines: Array.from({ length: 9 }, (_, i) => (
    <rect key={i} x={52 + i * 34} y={70 + ((i * 53) % 110)} width="16" height={110 + ((i * 71) % 130)} rx="8" fill="currentColor" opacity={0.4 + (i % 3) * 0.22} />
  )),
};

export function CoverArt({ cover, className = "" }: { cover: Cover; className?: string }) {
  return (
    <div className={`${styles.cover} ${styles[cover.palette] ?? styles.night} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        {motifs[cover.motif] ?? motifs.circles}
      </svg>
    </div>
  );
}
