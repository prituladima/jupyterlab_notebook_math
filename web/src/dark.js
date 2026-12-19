// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// Colours of 3D graphs in a dark theme. Everything is drawn as for a light theme and then turned around by style.css:
// invert(1) hue-rotate(180deg). For texts and lines that is right, but the shadows of a surface become pale and its colour
// fades. So what has a colour is drawn in the one that becomes the wanted colour when it is turned around.

/** hue-rotate(180deg), which is its own inverse. */
const rotated = (r, g, b) => [-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b];
const limited = (v) => Math.max(0, Math.min(255, v));

/** What style.css makes of a colour, and also the colour that it makes this one of. */
export const turnedAround = ([r, g, b]) => rotated(255 - r, 255 - g, 255 - b).map(limited);

/** Not the greys of the axes and of the plane. */
export const hasColor = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) > 0.45 * Math.max(r, g, b);

/** The colour that a surface, a curve or a point has in a dark theme. */
export const colorInDark = (rgb) => hasColor(rgb) ? rgb : turnedAround(rgb);
