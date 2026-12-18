import { useEffect, useState } from 'react';

type Breakpoint = 'tablet' | 'laptop';

export function useBreakpoint(): Breakpoint {
  const [bp, setBp] = useState<Breakpoint>('laptop');

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px) and (max-width: 1199px)');
    const update = () => {
      setBp(mq.matches ? 'tablet' : 'laptop');
    };
    mq.addEventListener('change', update);
    update();
    return () => mq.removeEventListener('change', update);
  }, []);

  return bp;
}
