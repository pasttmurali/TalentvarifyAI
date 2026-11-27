import React, { useEffect, useState } from 'react';
import { Briefcase } from 'lucide-react';

/**
 * Job cover image with a default placeholder.
 * Shows the placeholder when the job has no photo, or when the photo link is broken
 * (for example an uploaded file that no longer exists on the server).
 */
export default function JobImage({ src, title = '', className = 'h-36 w-full rounded-lg', imgClassName = '' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);

  if (src && !failed) {
    return <img src={src} alt={`${title} cover`} onError={() => setFailed(true)} className={`${className} object-cover ${imgClassName}`} />;
  }
  return (
    <div className={`${className} relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-blue-50 via-blue-100 to-indigo-50`} role="img" aria-label={`${title || 'Job'} (no photo)`}>
      <div className="absolute inset-0 bg-[url('/landing-network-bg.png')] bg-cover bg-center opacity-40" />
      <div className="relative flex flex-col items-center gap-2 px-4 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-blue-600 shadow-sm ring-1 ring-blue-100"><Briefcase size={24} /></span>
        {title && <span className="line-clamp-1 text-xs font-bold uppercase tracking-wider text-blue-800/70">{title}</span>}
      </div>
    </div>
  );
}
