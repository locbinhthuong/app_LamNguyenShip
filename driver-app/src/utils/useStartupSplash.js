import { useEffect } from 'react';

// Keep a brief launch scene (shorter than the previous 1.5s splash), then reveal
// the restored session. Slow startup does not incur another full animation wait.
export function useStartupSplash(loading) {
  useEffect(() => {
    const splash = document.getElementById('splash-screen');
    if (loading || !splash) return;
    let secondFrame;
    let removal;
    let firstFrame;
    const reveal = setTimeout(() => {
      firstFrame = requestAnimationFrame(() => {
        secondFrame = requestAnimationFrame(() => {
          window.dispatchEvent(new Event('driver-app-ready'));
          splash.classList.add('fade-out');
          splash.setAttribute('aria-hidden', 'true');
          removal = setTimeout(() => splash.remove(), 200);
        });
      });
    }, Math.max(0, 1200 - performance.now()));
    return () => {
      clearTimeout(reveal);
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      clearTimeout(removal);
    };
  }, [loading]);
}
