// ../pub-game-store/native/ui/Cover.jsx
// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useRef, useState } from 'react';
import { coverChoices, coverLoader } from './cover-loader.js';
import { Image, Text, View } from '@ps5-react/core';

  var SKELETON = { backgroundColor: "#212125" };
  var tinted = /* @__PURE__ */ new Map();
  var skeleton = (tint) => tint ? tinted.get(tint) ?? tinted.set(tint, { backgroundColor: tint }).get(tint) : SKELETON;
  function fill(style) {
    const {width,height,borderRadius}=Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
    return {width:typeof width==='number'?width:'100%',height:typeof height==='number'?height:'100%',borderRadius};
  }
  function Cover({ game, style, label = true, defer = false }) {
    if (defer) return (0, jsx)(View, { style: [skeleton(game.art.tint), style] });
    const urls = coverChoices(game.art);
    return (0, jsx)(ActiveCover, { game, style, label, urls }, JSON.stringify([game.id,...urls]));
  }
  function ActiveCover({game, style, label, urls}) {
    const [request,setRequest] = useState(undefined);
    const [loaded,setLoaded] = useState(null);
    const visible = Image.useCoverVisible();
    const seq = useRef(0);
    useEffect(() => {
      if (!visible) return;
      return coverLoader(game.id || urls[0], urls, r => setRequest(r && {...r,attempt:++seq.current}));
    }, [visible]);
    if (request === undefined && urls.length) return (0,jsx)(View,{style:[skeleton(game.art.tint),style]});
    const {uri,attempt,onError} = request || {};
    const onLoad = () => { if (request.onLoad()) setLoaded(uri); };
    // A homebrew app's art is its square icon: shown whole in the middle of the tile rather than cropped
    // to a cover's shape. One image: a dimmed copy behind it doubled every icon's decoded memory.
    if (uri && game.art.square) {
      const { width = 0, height = 0, borderRadius } = Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
      const side = Math.round(Math.min(width, height) * 0.72);
      return /* @__PURE__ */ (0, jsxs)(View, { style: [{ overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#17171a" }, style], children: [
        /* @__PURE__ */ (0, jsx)(
          Image,
          {
            source: { uri },
            resizeMode: "contain",
            style: { width: side, height: side, borderRadius: borderRadius ? Math.round(borderRadius * 1.5) : 0 },
            onLoad,
            onError
          },
          `${uri}#${attempt}`
        )
      ] });
    }
    if (uri) {
      return /* @__PURE__ */ (0, jsx)(View, { style: loaded === uri ? style : [skeleton(game.art.tint), style], children: /* @__PURE__ */ (0, jsx)(
        Image,
        {
          source: { uri },
          resizeMode: "cover",
          style: fill(style),
          onLoad,
          onError
        },
        `${uri}#${attempt}`
      ) });
    }
    return /* @__PURE__ */ (0, jsx)(View, { style: [{ overflow: "hidden" }, style], children: /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#212125", padding: 12 }, children: label && /* @__PURE__ */ (0, jsx)(Text, { style: { width: "100%", textAlign: "center", fontFamily: "Inter-Regular", fontSize: 21, color: "#a3a3ab", numberOfLines: 3, ellipsizeMode: "tail", lineHeight: 30 }, children: game.title }) }) });
  }

export { Cover };
