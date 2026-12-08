import { useEffect } from 'react';

/** Keep a public page out of search engines (the server will also send X-Robots-Tag) and set its title. */
export function useNoIndex(title: string) {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    const prev = document.title;
    document.title = title;
    return () => { meta.remove(); document.title = prev; };
  }, [title]);
}
