// Simple, original type symbols (24×24, drawn in currentColor). Dark accents use rgba so they read on any type colour.
const D = "rgba(0,0,0,.45)";
const ICON = {
  normal: `<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="3.5"/>`,
  fire: `<path d="M12 2c1 4.2 6.5 6.4 6.5 12.3a6.5 6.5 0 0 1-13 0c0-3.2 1.7-5.4 3.2-6.6 0 2.2.9 3.5 2.2 3.8C10.6 7.6 9.8 5 12 2z"/>`,
  water: `<path d="M12 2.5C9.2 7.2 5.5 10.8 5.5 15a6.5 6.5 0 0 0 13 0c0-4.2-3.7-7.8-6.5-12.5z"/><path d="M9 15.5a3 3 0 0 0 3 3" fill="none" stroke="${D}" stroke-width="1.6" stroke-linecap="round"/>`,
  electric: `<path d="M13.5 2 4.5 13.5h6.5L9.8 22l9.7-12h-6.6z"/>`,
  grass: `<path d="M4.5 19.5C4.5 10 10.5 4 20 4c0 9.5-6 15.5-15.5 15.5z"/><path d="M4.5 19.5 14 10" fill="none" stroke="${D}" stroke-width="1.8" stroke-linecap="round"/>`,
  ice: `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6"/><path d="M9.5 3.8 12 6.3l2.5-2.5M9.5 20.2l2.5-2.5 2.5 2.5"/></g>`,
  fighting: `<path d="M6 9.5a2 2 0 0 1 4 0V8a2 2 0 0 1 4 0v.5a2 2 0 0 1 4 0V15a6 6 0 0 1-6 6h-1.5A4.5 4.5 0 0 1 6 16.5z"/><path d="M10 9.5V13M14 8.5V13M6 13.2h5.5" fill="none" stroke="${D}" stroke-width="1.5" stroke-linecap="round"/>`,
  poison: `<circle cx="9" cy="14.5" r="5.5"/><circle cx="16.5" cy="7.5" r="3.5"/><circle cx="17.5" cy="17" r="2.5"/>`,
  ground: `<path d="M2 20 9 8l4 6 3-4 6 10z"/><path d="M7.2 11.1 9 13.5l1.6-2.2" fill="none" stroke="${D}" stroke-width="1.5" stroke-linejoin="round"/>`,
  flying: `<path d="M2 8.5c6 .2 9.8 2.4 11.8 6.3C15.6 9.8 18.6 6 22 4c-.8 8.6-4.6 15.6-12.4 16C5.6 20.2 2.6 15 2 8.5z"/><path d="M6 12.5c2.5 1.5 4.5 3.5 6 6.5" fill="none" stroke="${D}" stroke-width="1.5" stroke-linecap="round"/>`,
  psychic: `<path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3.6" fill="${D}"/><circle cx="12" cy="12" r="1.5"/>`,
  bug: `<ellipse cx="12" cy="14.5" rx="6" ry="7"/><circle cx="12" cy="6" r="3"/><path d="M12 8.5v13" stroke="${D}" stroke-width="1.5"/><path d="M10.5 3.5 8 1.5M13.5 3.5 16 1.5M6.2 12 3 10.5M17.8 12 21 10.5M6.2 16.5 3 18M17.8 16.5 21 18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  rock: `<path d="M7.5 3.5h8.5l5.5 7-3 9.5H6.5L2.5 12z"/><path d="M7.5 3.5 10 11l-7.5 1M10 11h8.5l3-.5M10 11l-3.5 9" fill="none" stroke="${D}" stroke-width="1.4" stroke-linejoin="round"/>`,
  ghost: `<path d="M5 21.5V11a7 7 0 0 1 14 0v10.5l-2.4-2-2.3 2-2.3-2-2.3 2-2.3-2z"/><ellipse cx="9.5" cy="11" rx="1.4" ry="2" fill="${D}"/><ellipse cx="14.5" cy="11" rx="1.4" ry="2" fill="${D}"/>`,
  dragon: `<path d="M3 20.5c.4-5.6 3.2-9.4 8-10.6L8.5 3l6 5 5.5-3-2 6.2c2.2 2 2.4 5.2.5 7.5l-3.2-1.2-1.8 3.3-2-3.3-3.8 3.6z"/><circle cx="15.2" cy="12" r="1.2" fill="${D}"/>`,
  dark: `<path d="M15.5 2.8a9.5 9.5 0 1 0 6 15.4A8 8 0 0 1 15.5 2.8z"/>`,
  steel: `<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="3.6" stroke-dasharray="3.3 3.45"/><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="3.4"/>`,
  fairy: `<path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z"/><circle cx="19" cy="4.5" r="1.6"/><circle cx="5" cy="19.5" r="1.2"/>`,
  stellar: `<path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.2 5.8 20.9l1.6-7L2 9.2l7.1-.6z"/>`,
};

/** Inline SVG symbol for a type. */
export const typeIcon = (t, cls = "ti") => ICON[t]
  ? `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICON[t]}</svg>` : "";
