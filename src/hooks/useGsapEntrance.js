import { useEffect, useRef } from 'react';

const useGsapEntrance = ({
  selector = null,
  y = 16,
  duration = 0.48,
  stagger = 0.08,
  ease = 'power3.out',
} = {}) => {
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined') return undefined;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (reducedMotion?.matches) return undefined;

    let cancelled = false;
    let context;

    import('gsap')
      .then(({ gsap }) => {
        if (cancelled || !rootRef.current) return;

        context = gsap.context(() => {
          const targets = selector ? gsap.utils.toArray(selector, root) : root;
          if (Array.isArray(targets) && targets.length === 0) return;

          gsap.from(targets, {
            autoAlpha: 0,
            y,
            duration,
            stagger,
            ease,
            clearProps: 'all',
          });
        }, root);
      })
      .catch(() => {
        // Animation is progressive enhancement and must never block core UI.
      });

    return () => {
      cancelled = true;
      context?.revert();
    };
  }, [selector, y, duration, stagger, ease]);

  return rootRef;
};

export default useGsapEntrance;
