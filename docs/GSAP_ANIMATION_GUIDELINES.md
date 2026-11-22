# GSAP animation integration

## Scope
- GSAP is a progressive enhancement for complex, timeline-based entrance effects.
- Framer Motion remains responsible for swipe gestures, drag physics, card exit transitions, and motion values.
- CSS remains responsible for simple hover, focus, and loading transitions.
- Do not animate the same DOM element with GSAP and Framer Motion simultaneously.

## Implemented
- Lazy-loaded GSAP entrance effects for Discover profile captions and the match celebration.
- Match celebration sequence staggers title, supporting text, profile portraits, and actions.
- The reusable hook scopes selectors to a component, checks reduced-motion preferences, cancels pending imports on unmount, and reverts GSAP context during cleanup.
- GSAP is split from the initial route bundle and loaded only when an animated component mounts.

## Performance and accessibility rules
- Prefer transform and opacity properties.
- Keep animation duration short and non-blocking.
- Never delay API requests, navigation, authentication, or user input for animation completion.
- Avoid continuous decorative animation and unnecessary layout-affecting properties.
- Reduced-motion users receive the same content and controls without entrance motion.
- Keep focus order, accessible names, and dialog semantics independent of animation.
- Add new GSAP effects only where they materially improve comprehension or feedback.
