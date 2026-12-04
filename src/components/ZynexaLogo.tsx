import React from 'react';

interface ZynexaLogoProps {
  size?: number;
  className?: string;
}

export const ZynexaLogo: React.FC<ZynexaLogoProps> = ({ size = 36, className = '' }) => {
  const id = React.useId();
  const gradMain = `zynexa-grad-${id}`;
  const gradGlow = `zynexa-glow-${id}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradMain} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="50%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
        <radialGradient id={gradGlow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.24" />
          <stop offset="70%" stopColor="#3B82F6" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#05070E" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Outer subtle neural frame */}
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="16"
        fill="#080E1E"
        stroke={`url(#${gradMain})`}
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="32" r="24" fill={`url(#${gradGlow})`} />

      {/* Subtle neural hemisphere circuit arcs */}
      <path
        d="M17 25C13.5 29.5 13.5 34.5 17 39"
        stroke="#38BDF8"
        strokeOpacity="0.4"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M47 25C50.5 29.5 50.5 34.5 47 39"
        stroke="#A855F7"
        strokeOpacity="0.45"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* Secondary neural synaptic bridges */}
      <path
        d="M21 20L32 27L43 20"
        stroke="#38BDF8"
        strokeOpacity="0.32"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21 44L32 37L43 44"
        stroke="#A855F7"
        strokeOpacity="0.32"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Primary distinctive neural Z geometry */}
      <path
        d="M19 19.5H45L20 44.5H45"
        stroke={`url(#${gradMain})`}
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Synaptic neural nodes */}
      <circle cx="19" cy="19.5" r="3" fill="#38BDF8" />
      <circle cx="45" cy="19.5" r="3" fill="#60A5FA" />
      <circle cx="32" cy="32" r="2.8" fill="#E0F2FE" stroke="#38BDF8" strokeWidth="1.5" />
      <circle cx="20" cy="44.5" r="3" fill="#818CF8" />
      <circle cx="45" cy="44.5" r="3" fill="#C084FC" />
    </svg>
  );
};
