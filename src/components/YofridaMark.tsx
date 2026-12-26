import React from 'react';

interface YofridaMarkProps {
  className?: string;
  size?: number;
}

export const YofridaMark: React.FC<YofridaMarkProps> = ({ className = '', size = 32 }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#0F766E" />
      <circle cx="32" cy="32" r="20" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeOpacity="0.22" />
      <path d="M20 37h24c0 7.2-5.4 13-12 13s-12-5.8-12-13Z" fill="#FFFFFF" />
      <rect x="17.5" y="34" width="29" height="3.5" rx="1.75" fill="#FFFFFF" />
      <path
        d="M26 29c0-2.5 1.8-3.8 1.8-6.4M32 28c0-3 2-4.4 2-7.4M38 29c0-2.5 1.8-3.8 1.8-6.4"
        fill="none"
        stroke="#CCFBF1"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
};
