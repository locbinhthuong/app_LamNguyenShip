import React, { useEffect, useState } from 'react';

export default function FestiveBackdrop() {
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  return <>
    <div className="tet-app-backdrop" aria-hidden="true" />
    <div className={`tet-petals ${hidden ? 'is-paused' : ''}`} aria-hidden="true">
      {[4, 96, 12, 88, 23, 77, 7, 93].map((left, i) => <img key={i} src="/assets/mai-blossom.svg" alt=""
        style={{ left: `${left}%`, '--delay': `${-i * 3.4}s`, '--duration': `${19 + i % 4 * 3}s`, '--size': `${12 + i % 3 * 4}px` }} />)}
    </div>
  </>;
}
