// ../pub-game-store/native/ui/FocusRing.jsx
// reconstructed from the esbuild bundle in eboot.bin

import { jsx } from 'react/jsx-runtime';
import { useEffect } from 'react';
import { Animated, Easing, View, motion, useAnimatedValue, useIsFocused } from '@ps5-react/core';
import { focusStyle } from './focus-geometry.js';
import { px } from './scale.js';

  var SHINE_MS2 = 6e3;
  var shine = {
    type: "radial",
    width: px(1.5),
    size: 3,
    stops: [
      { color: "#ffffff00", offset: 0.25 },
      { color: "#ffffffc7", offset: 0.5 },
      { color: "#ffffff00", offset: 0.75 }
    ]
  };
  var fade = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { type: "tween", duration: 0.3, ease: [0, 0, 0.2, 1] }
  };
  function ShineBorder({ radius }) {
    const angle = useAnimatedValue(0);
    (0, useEffect)(() => {
      const run = Animated.loop(Animated.timing(angle, { toValue: 360, duration: SHINE_MS2, easing: Easing.linear }));
      run.start();
      return () => run.stop();
    }, []);
    return /* @__PURE__ */ (0, jsx)(motion.View, { ...fade, pointerEvents: "none", style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, children: /* @__PURE__ */ (0, jsx)(Animated.View, { style: [{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, { borderRadius: px(radius), borderGradient: shine, borderGradientAngle: angle }] }) });
  }
  const RING_RADIUS = { full: 14999, lg: 18, md: 12 };
  function FocusRing({ round = "md", halo = false, radius }) {
    const focused = useIsFocused();
    if (!focused) return null;
    return (0, jsx)(View, { pointerEvents: "none", style: focusStyle(radius ?? RING_RADIUS[round], halo) });
  }
  function FocusFrame({ round = "lg" }) {
    const focused = useIsFocused();
    if (!focused) return null;
    return /* @__PURE__ */ (0, jsx)(ShineBorder, { radius: round === "2xl" ? 16 : round === "xl" ? 12 : 8 });
  }

export { FocusFrame, FocusRing, ShineBorder };
