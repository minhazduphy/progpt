"use client";

import { ringOffset } from "@/lib/data";

/**
 * Circular "fit score" ring. SVG; the number sits in the middle.
 * viewBox is fixed at 48×48 (r=20, circumference ≈ 125.6) and scales via width/height.
 */
export default function FitRing({
  score,
  size = 56,
  ring = "#2F6B54",
  track = "#E5E9DF",
  text = "#1c1a14",
  font = "Newsreader,serif",
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" style={{ display: "block", flex: "none" }}>
      <circle cx="24" cy="24" r="20" fill="none" stroke={track} strokeWidth="4" />
      <circle
        cx="24" cy="24" r="20" fill="none" stroke={ring} strokeWidth="4"
        strokeLinecap="round" strokeDasharray="125.6" strokeDashoffset={ringOffset(score)}
        transform="rotate(-90 24 24)"
      />
      <text
        x="24" y="25" textAnchor="middle" dominantBaseline="middle"
        fontFamily={font} fontSize="15" fontWeight="600" fill={text}
      >
        {score}
      </text>
    </svg>
  );
}
