import React from 'react';

export default function BrandLogo({ inverse = false, compact = false }) {
  return (
    <div className="flex items-center gap-3" aria-label="TalentVerifyAI">
      <img
        src="/talentverify-logo.png"
        alt="TalentVerifyAI logo"
        className={`${compact ? 'h-20 w-20 rounded-2xl' : 'h-11 w-11 rounded-xl'} shrink-0 object-cover shadow-sm`}
      />
      {!compact && <span className={`hidden text-xl font-extrabold tracking-tight min-[430px]:inline ${inverse ? 'text-white' : 'text-slate-900'}`}>TalentVerify<span className={inverse ? 'text-cyan-300' : 'text-blue-600'}>AI</span></span>}
    </div>
  );
}
