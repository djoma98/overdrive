// Static highlights over the soft-light canvas. No framebuffer reads or animated filters.
function sheen(top, middle, bottom, edge) {
  return {
    borderColor: edge, borderWidth: 1,
    backgroundGradient: { type: 'linear', angle: 115, stops: [
      { color: top, offset: 0 }, { color: middle, offset: 0.45 }, { color: bottom, offset: 1 }
    ] }
  };
}
export const panel = sheen('#27272bf7', '#19191df5', '#141417f7', '#ffffff24');
export const tile = sheen('#ffffff17', '#ffffff0c', '#ffffff10', '#ffffff19');
export const selected = sheen('#ffffff30', '#ffffff1c', '#ffffff25', '#ffffff35');
