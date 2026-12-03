import React, { useState } from 'react';

/**
 * Renders the first `limit` items, then a "+N more" / "Show less" button.
 * Use inside an existing flex-wrap container of chips, e.g.
 *   <div className="flex flex-wrap gap-2"><MoreList items={skills} render={(s) => <Chip key={s} />} /></div>
 */
export default function MoreList({ items = [], limit = 10, render, className = '' }) {
  const [showAll, setShowAll] = useState(false);
  const list = (items || []).filter((item) => item !== null && item !== undefined && item !== '');
  const shown = showAll ? list : list.slice(0, limit);
  return (
    <>
      {shown.map((item, index) => render(item, index))}
      {list.length > limit && (
        <button
          type="button"
          onClick={(event) => { event.stopPropagation(); setShowAll((value) => !value); }}
          className={`rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50 ${className}`}
        >
          {showAll ? 'Show less' : `+${list.length - limit} more`}
        </button>
      )}
    </>
  );
}
