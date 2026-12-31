// ../pub-game-store/native/game/SourcePicker.jsx
// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { performanceLabel } from '../state/lab.js';
import { contentGroups } from './content-groups.js';
import { VersionFace } from './VersionSheet.jsx';
import { describeSource, isOverdriveCdn, preferredRelease, sourceSections } from './sources.js';
import { useT } from '../i18n/index.js';
import { CdnAura, CdnSpark } from '../ui/CdnAura.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { PlatformBadge } from '../ui/PlatformBadge.jsx';
import { SideSheet } from '../ui/SideSheet.jsx';
import { colors } from '../ui/colors.js';
import { formatBytes } from '../state/size.js';
import { useJobs } from '../downloads/useQueue.js';
import { sourceDetail, measuredBytes, sourceSize } from './source-size.js';
import { createNameLookup, inspectSource } from './source-filename.js';
import { Http, Text, View, useIsFocused } from '@ps5-react/core';

  const filenames = createNameLookup(Http);
  const SECTION = {
    review: "Check file type · conflicting labels", full: "Full game", dlc: "Add-ons (DLC)", backport: "Backports & unlocks", fix: "Fixes & updates"
  };
  // Whether the source suits this console: a tinted icon and words, readable without the colour.
  function StatusLine({ status }) {
    // A DLC is neither: a neutral note, not a pass or a warning.
    const tint = status.tone === "ok" ? colors.ok : status.tone === "info" ? colors.muted : colors.warn;
    const icon = status.tone === "ok" ? "circleCheck" : status.tone === "info" ? "package" : "alert";
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 9 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 18, color: tint }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { width: 423, fontFamily: "Inter-Regular", fontSize: 20, color: tint, numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 28 }, children: status.text })
    ] });
  }
  function RowFace({ release, measured, info, checked, bb, icon, name, detail: detail2, recommended, current, cdn, status, platform }) {
    const t2 = useT();
    const focused = useIsFocused();
    const [found, setFound] = useState(null);
    const page = info.page;
    const meta = found?.page === page ? found.meta : null;
    const filename = checked?.name || meta?.name || release.bbFilename || info.named;
    const shown = sourceSize(release, measured, checked, meta);
    const size = shown.bytes ? (shown.exact ? "" : "≈") + formatBytes(shown.bytes) : "";
    useEffect(() => {
      if (!focused || !page || checked === undefined || (checked?.bytes && checked?.name)) return;
      let active = true;
      const timer = setTimeout(() => {
        filenames.pageInfo(info).then(meta => {
          if (active && meta) setFound({page, meta});
        }).catch(() => {});
      }, 300);
      return () => { active = false; clearTimeout(timer); };
    }, [focused, page, checked]);
    const ink2 = focused ? colors.fg : colors.muted;
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      cdn ? /* @__PURE__ */ (0, jsx)(CdnAura, { radius: 8, width: 492 }) : null,
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      cdn ? /* @__PURE__ */ (0, jsx)(CdnSpark, { size: 18 }) : /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 18, color: ink2 }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f2f3" }, children: name }),
          bb ? (0, jsx)(View, { style: { borderRadius: 5, backgroundColor: "#223a4b", paddingHorizontal: 7, paddingVertical: 2 },
            children: (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 17, fontWeight: 600, color: "#9de8ff", lineHeight: 23 }, children: "BB" }) }) : null,
          platform ? /* @__PURE__ */ (0, jsx)(PlatformBadge, { platforms: [platform], scale: 0.8 }) : null,
          recommended ? /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: "#f2f2f3", paddingHorizontal: 9, paddingVertical: 2 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: "#000000", lineHeight: 24 }, children: t2("sources.recommended") }) }) : null
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ width: 432, fontFamily: "Inter-Regular", fontSize: 21, numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }, { color: ink2 }], children: sourceDetail(detail2, shown.bytes) || t2("sources.noDetails") }),
        filename && filename !== detail2 ? (0, jsx)(Text, {
          style: { width: 432, fontFamily: "Inter-Regular", fontSize: 19, lineHeight: 26,
            color: focused ? "#c3e6ff" : "#a1b4c8", numberOfLines: focused ? 4 : 1, ellipsizeMode: "tail" },
          children: filename
        }) : null,
        status ? /* @__PURE__ */ (0, jsx)(StatusLine, { status }) : null
      ] }),
      /* @__PURE__ */ (0, jsx)(Text, { style: [{ width: 122, fontFamily: "Inter-Regular", fontSize: 20, textAlign: "end", lineHeight: 30 }, { color: ink2 }], children: size ?? "" }),
      /* @__PURE__ */ (0, jsx)(View, { style: { width: 27, alignItems: "flex-end" }, children: current ? /* @__PURE__ */ (0, jsx)(Icon, { name: "check", size: 18, color: colors.fg }) : null })
    ] });
  }
  function Section2({ jobs, group, items, selected, recommended, onPick }) {
    const infos = items.map(item => inspectSource(item.release));
    const hashes = infos.filter(info => info.hash).map(info => info.hash).join(",");
    const [results, setResults] = useState(null);
    useEffect(() => {
      if (!hashes) return;
      let active = true;
      filenames.metadata(hashes.split(",")).then(map => {
        if (active) setResults({hashes, map});
      }).catch(() => { if (active) setResults({hashes, map: new Map()}); });
      return () => { active = false; };
    }, [hashes]);
    const t2 = useT();
    const title = SECTION[group];
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 6 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { marginBottom: 6, gap: 3, paddingHorizontal: 18 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#8a8a94" }, children: `${title} \xB7 ${items.length}` }),
      ] }),
      items.map(({ release, index }, row) => {
        const { name, detail: detail2, status, platform, group: access } = describeSource(release);
        return /* @__PURE__ */ (0, jsx)(View, { autoFocus: index === selected, onPress: () => onPick(index), style: (_state) => [{ position: "relative", minHeight: 84, flexDirection: "row", alignItems: "center", gap: 18, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12 }, _state.focused ? { backgroundColor: "#212125" } : null], children: /* @__PURE__ */ (0, jsx)(
          RowFace,
          {
            icon: access === "browser" ? "external" : "download",
            name,
            detail: [detail2,performanceLabel(release)].filter(Boolean).join(" · "),
            release,
            measured: measuredBytes(release, jobs),
            status,
            platform,
            info: infos[row],
            checked: !infos[row].hash ? null : results?.hashes === hashes ? results.map.get(infos[row].hash) || null : undefined,
            bb: release.bbCatalog || release.source === "blackbox-extra",
            cdn: isOverdriveCdn(release.provider),
            recommended: index === recommended && group === "full" && access !== "browser",
            current: index === selected
          }
        ) }, release.id);
      })
    ] });
  }
  function Versions({ editions, current, onEdition }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 6 }, children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { marginBottom: 6, paddingHorizontal: 18, fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#8a8a94" }, children: `${t2("sources.section.versions")} \xB7 ${editions.length}` }),
      editions.map(
        (edition2, index) => /* @__PURE__ */ (0, jsx)(View, { onPress: () => onEdition(edition2), style: (_state2) => [{ position: "relative", flexDirection: "row", alignItems: "center", gap: 24, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 18 }, _state2.focused ? { backgroundColor: "#212125" } : null], children: /* @__PURE__ */ (0, jsx)(
          VersionFace,
          {
            edition: edition2,
            here: edition2.id === current,
            recommended: index === 0 && edition2.platform === "ps5",
            twin: editions.some((other) => other !== edition2 && other.platform === edition2.platform)
          }
        ) }, edition2.id)
      )
    ] });
  }
  function SourcePicker({ title, releases, selected, submit, editions = [], current, onEdition, onClose }) {
    const { jobs } = useJobs();
    const recommended = preferredRelease(releases);
    const raw = sourceSections(releases);
    const sections = contentGroups(raw);
    const notes = [...(releases.notes || []),...raw.filter(s=>s.group==='unavailable').flatMap(s=>s.items.map(i=>i.release))];
    const pick2 = (index) => {
      submit(index);
      onClose();
    };
    const t2 = useT();
    return /* @__PURE__ */ (0, jsx)(SideSheet, { title: t2("sources.title"), subtitle: title, onClose, children: /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 42, padding: 9, paddingBottom: 48 }, children: [
      editions.length > 1 ? /* @__PURE__ */ (0, jsx)(
        Versions,
        {
          editions,
          current,
          onEdition: (edition2) => {
            onClose();
            if (edition2.id !== current) onEdition(edition2.id);
          }
        }
      ) : null,
      sections.map(({group,items}) => (0, jsx)(Section2, {
        jobs, group, items, selected, recommended, onPick: pick2
      }, group)),
      notes.length > 0 && (0,jsxs)(View,{style:{gap:10},children:[
        (0,jsx)(Text,{style:{color:'#afb8c7',fontSize:21},children:'Unavailable · '+notes.length}),
        ...notes.map(r=>(0,jsx)(View,{onPress:()=>{},style:s=>({padding:14,borderRadius:12,backgroundColor:s.focused?'#33394a':'#171b24'}),children:
          (0,jsx)(Text,{style:{fontSize:20,color:'#ccd4df'},children:
            'BB · '+(r.category || 'game').toUpperCase()+' · '+r.provider+' · '+r.label+'\n'+(r.reason || r.unavailableReason)})
        },r.id))
      ]})
    ] }) });
  }

export { SourcePicker };
