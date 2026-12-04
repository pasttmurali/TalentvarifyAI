import React from 'react';

export default function BrandLogo({ inverse = false, compact = false, textFromSm = false }) {
  // textFromSm: show the "Talquev" text only from 640px, so small headers have room
  const textVisibility = textFromSm ? 'hidden sm:inline' : 'hidden min-[430px]:inline';
  return (
    <div className="flex items-center gap-3" aria-label="Talquev">
      <img
        src="/talquev-mark.png"
        alt="Talquev logo"
        className={`${compact ? 'h-20 w-20' : 'h-11 w-11'} shrink-0 object-contain`}
      />
      {!compact && <span className={`${textVisibility} text-xl font-extrabold tracking-tight ${inverse ? 'text-white' : 'text-slate-900'}`}>Talquev</span>}
    </div>
  );
}
