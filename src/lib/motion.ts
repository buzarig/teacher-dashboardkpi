/**
 * Motion tokens shared by the JavaScript animations; the CSS `--duration-*` tokens in
 * `globals.css` mirror the durations.
 */
export const MOTION = {
  duration: { fast: 0.15, base: 0.2, slow: 0.25 }, // seconds; all within 150–250 ms
  ease: { out: [0.16, 1, 0.3, 1], in: [0.5, 0, 0.75, 0] } as const,
  distance: { pageY: 6, staggerY: 4 }, // px; at most 8 px
  stagger: { stepMs: 25, maxIndex: 11 }, // the last item starts at 275 ms and ends at 475 ms
  transition: {
    base: { type: 'tween', duration: 0.2, ease: [0.16, 1, 0.3, 1] },
    layout: { type: 'tween', duration: 0.25, ease: [0.16, 1, 0.3, 1] },
  },
} as const;

export const pageVariants = { hidden: { opacity: 0, y: 6 }, shown: { opacity: 1, y: 0 } };
