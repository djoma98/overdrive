// Parent dimensions and these radii are already in screen pixels.
export function focusStyle(radius, halo = false) {
  const inset = 2;
  return {
    position:"absolute", left:inset, right:inset, top:inset, bottom:inset,
    borderRadius: Math.max(0, radius - inset),
    borderWidth: 3, borderColor: halo ? "#26769a" : "#bcecff"
  };
}
