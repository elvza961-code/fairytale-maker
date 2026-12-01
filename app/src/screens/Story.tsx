import * as Speech from "expo-speech";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type ScrollViewInstance } from "react-native";
import { reportStory } from "../api";
import { Body, Button, Chip, FONT, IconButton, Panel } from "../components/ui";
import { cachedVoiceLanguage } from "../deviceVoice";
import type { Strings } from "../i18n";
import { createCloudEngine } from "../cloudVoice";
import { fullyOffline, offlineMap } from "../offlineMatch";
import { shareStoryPdf } from "../sharePdf";
import { ParentalGate } from "./Gate";
import { FavouriteButton } from "./FavouriteButton";
import type { OfflineState } from "./Library";
import { ReadAloud, splitSentences, startSleepTimer, type PlayerState, type SpeechEngine } from "../readAloud";
import { buildReadingUnits, cloudTexts } from "../readingUnits";
import { personalise, type SavedStory } from "../story";
import { SPACE, TYPE, type Palette } from "../theme";

const expoEngine: SpeechEngine = {
  speak: (text, o) => Speech.speak(text, { language: o.language, rate: o.rate, volume: o.volume, onDone: o.onDone, onStopped: o.onStopped, onError: o.onError as () => void }),
  stop: () => Speech.stop(),
};

const TIMERS = [0, 5, 10, 15];

export function StoryScreen({
  p,
  s,
  story,
  childNames,
  bedtime,
  rate,
  cloudVoice,
  preferCloud,
  textScale,
  onTextScale,
  onBedtime,
  onNew,
  onContinue,
  painting,
  onReadingChange,
  scrollRef,
  onFavourite,
  onRoutine,
  autoRoutine,
  offlineState,
  onSaveOffline,
}: {
  p: Palette;
  s: Strings;
  story: SavedStory;
  childNames: string[];
  bedtime: boolean;
  rate: number;
  /** The server voice is reachable and the parent chose it. */
  cloudVoice: boolean;
  /** The parent chose the soothing voice (Settings), whether or not the server is reachable now. */
  preferCloud: boolean;
  textScale: number;
  onTextScale: (n: number) => void;
  onBedtime: (b: boolean) => void;
  onNew: () => void;
  /** Ask for the next part of this story. */
  onContinue: () => void;
  /** The story picture is still being painted. */
  painting: boolean;
  onReadingChange: (reading: boolean) => void;
  scrollRef: React.RefObject<ScrollViewInstance | null>;
  onFavourite: () => void;
  /** Start the goodnight routine. */
  onRoutine: () => void;
  /** Start it automatically when read-aloud finishes. */
  autoRoutine: boolean;
  offlineState?: OfflineState;
  onSaveOffline: () => void;
}) {
  const title = personalise(story.title, childNames, story.language);
  const paragraphs = useMemo(() => story.paragraphs.map((x) => personalise(x, childNames, story.language)), [story, childNames]);

  // Reading units come from one function (buildReadingUnits). The cloud voice reads whole
  // paragraphs split at the names, and each name is a short device-voice unit, so a name
  // never reaches the server. The device voice reads sentence by sentence.
  // offsets[i] = first unit of paragraph i.
  // Offline voice: saved files hold only the name-free cloud texts, so they keep working
  // when the name changes. They are used only when the parent chose the soothing voice.
  const cloudUnits = useMemo(() => buildReadingUnits(story, childNames, true), [story, childNames]);
  const offline = useMemo(() => offlineMap(story.offlineAudio, cloudTexts(cloudUnits)), [story.offlineAudio, cloudUnits]);
  const cloud = cloudVoice || (preferCloud && fullyOffline(story.offlineAudio, cloudTexts(cloudUnits)));
  const units = useMemo(() => (cloud ? cloudUnits : buildReadingUnits(story, childNames, false)), [cloud, cloudUnits, story, childNames]);
  const { sentences, offsets } = useMemo(() => {
    const offs: number[] = [];
    units.forEach((u, i) => {
      if (u.para >= 0 && offs[u.para] === undefined) offs[u.para] = i;
    });
    return { sentences: units.map((u) => u.text), offsets: offs };
  }, [units]);

  // Bedtime mode reads 15% slower.
  const effectiveRate = rate * (bedtime ? 0.85 : 1);
  const [player, setPlayer] = useState<PlayerState>({ status: "idle", index: 0, total: sentences.length, volume: 1 });
  const ctl = useRef<ReadAloud | null>(null);
  const [timer, setTimer] = useState(0);
  const cancelTimer = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!story.tts) return;
    const cloudEngine = cloud ? createCloudEngine(story.language, title, expoEngine, offline) : null;
    const engine = cloudEngine ? routeByVoice(units, cloudEngine, expoEngine) : expoEngine;
    const r = new ReadAloud(engine, sentences, { language: cachedVoiceLanguage(story.language), rate: effectiveRate, onChange: setPlayer });
    ctl.current = r;
    setPlayer(r.snapshot);
    return () => {
      // Leaving the screen or opening another story stops the old audio (UAT T7).
      r.dispose();
      cancelTimer.current?.();
      ctl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.id, story.tts, sentences, cloud, units, offline]);

  useEffect(() => ctl.current?.setRate(effectiveRate), [effectiveRate]);
  useEffect(() => onReadingChange(player.status === "playing"), [player.status, onReadingChange]);
  useEffect(() => {
    if (autoRoutine && player.status === "finished") onRoutine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.status]);

  const setSleep = (min: number) => {
    cancelTimer.current?.();
    cancelTimer.current = null;
    setTimer(min);
    if (min > 0 && ctl.current) cancelTimer.current = startSleepTimer(ctl.current, min, () => setTimer(0));
  };

  // Keep the sentence being read in view (UAT T4).
  const paraY = useRef<number[]>([]);
  const panelY = useRef(0);
  const current = player.status === "playing" || player.status === "paused" ? player.index : -1;
  const currentPara = current >= 0 ? units[current]?.para ?? -2 : -2;
  useEffect(() => {
    if (current < 0) return;
    let para = -1;
    for (let i = 0; i < offsets.length; i++) if (offsets[i] <= current) para = i;
    const y = para < 0 ? 0 : (paraY.current[para] ?? 0) + panelY.current;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 140), animated: true });
  }, [current, offsets, scrollRef]);

  const [pdfGate, setPdfGate] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState(false);
  const sharePdf = async () => {
    setPdfGate(false);
    setPdfBusy(true);
    setPdfError(false);
    try {
      await shareStoryPdf({ title, paragraphs, language: story.language, footer: s.pdfFooter, accent: p.mode === "light" ? p.accent : "#5B4FD6" });
    } catch {
      setPdfError(true);
    } finally {
      setPdfBusy(false);
    }
  };

  const [reporting, setReporting] = useState(false);
  const [picFailed, setPicFailed] = useState(false);
  useEffect(() => setPicFailed(false), [story.imageUrl]);
  const [reported, setReported] = useState(false);

  const fontSize = Math.round(TYPE.story.fontSize * textScale);
  const playing = player.status === "playing";

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconButton p={p} icon="chevron-back" label={s.back} onPress={onNew} />
        <View style={{ flex: 1 }} />
        <FavouriteButton p={p} s={s} on={!!story.favourite} onPress={onFavourite} />
        <IconButton p={p} icon="text" size={16} label={s.smaller} onPress={() => onTextScale(Math.max(0.8, +(textScale - 0.15).toFixed(2)))} />
        <IconButton p={p} icon="text" size={26} label={s.larger} onPress={() => onTextScale(Math.min(1.9, +(textScale + 0.15).toFixed(2)))} />
        <IconButton p={p} icon={bedtime ? "moon" : "moon-outline"} label={s.bedtime} selected={bedtime} onPress={() => onBedtime(!bedtime)} />
      </View>

      {story.tts && (
        <Panel p={p} style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              p={p}
              style={{ flex: 1, minHeight: 60 }}
              icon={playing ? "pause" : "play"}
              title={playing ? s.pause : player.status === "paused" ? s.resume : s.play}
              onPress={() => ctl.current?.toggle()}
            />
            <Button p={p} kind="secondary" icon="stop" title="" label={s.stop} style={{ width: 60, minHeight: 60 }} disabled={player.status === "idle"} onPress={() => ctl.current?.stop()} />
          </View>
          {offlineState === "none" && (
            <Button p={p} kind="plain" icon="cloud-download-outline" title={s.saveOffline} onPress={onSaveOffline} style={{ alignSelf: "flex-start", paddingHorizontal: 0 }} />
          )}
          {offlineState === "saving" && <Button p={p} kind="plain" title={s.savingOffline} loading onPress={() => {}} style={{ alignSelf: "flex-start" }} />}
          {offlineState === "saved" && <Text style={{ fontFamily: FONT, color: p.accent, fontSize: 13 }}>☁️ {s.savedOffline}</Text>}
          <Text style={{ fontFamily: FONT, color: p.textMuted, fontSize: 13 }}>
            {cloud ? `🎙 ${s.voiceCloud}` : `🔈 ${s.voiceDevice}`}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Text style={{ fontFamily: FONT, color: p.textMuted, fontSize: 14, marginRight: 4 }}>{s.sleepTimer}</Text>
            {TIMERS.map((m) => (
              <Chip key={m} p={p} label={m ? s.minutes(m) : s.off} selected={timer === m} onPress={() => setSleep(m)} />
            ))}
          </View>
        </Panel>
      )}

      <View onLayout={(e: LayoutChangeEvent) => (panelY.current = e.nativeEvent.layout.y)}>
        <Panel p={p} style={{ paddingHorizontal: 24, paddingVertical: 28 }}>
          {story.imageUrl && !picFailed ? (
            <Image
              source={{ uri: story.imageUrl }}
              accessibilityLabel={title}
              onError={() => setPicFailed(true)}
              resizeMode="cover"
              style={{ width: "100%", aspectRatio: 16 / 10, borderRadius: 14, marginBottom: 20, backgroundColor: p.chip }}
            />
          ) : painting ? (
            <View
              accessibilityLabel={s.pictureLoading}
              style={{ width: "100%", aspectRatio: 16 / 10, borderRadius: 14, marginBottom: 20, backgroundColor: p.chip, alignItems: "center", justifyContent: "center", gap: 8 }}
            >
              <Ionicons name="color-palette-outline" size={28} color={p.chipText} />
              <Text style={{ fontFamily: FONT, color: p.chipText, fontSize: 14 }}>{s.pictureLoading}</Text>
            </View>
          ) : null}
          <Text
            accessibilityRole="header"
            style={{ fontFamily: FONT, fontSize: Math.round(TYPE.storyTitle.fontSize * textScale), lineHeight: Math.round(TYPE.storyTitle.lineHeight * textScale), fontWeight: "800", letterSpacing: TYPE.storyTitle.letterSpacing, color: p.text, backgroundColor: currentPara === -1 ? p.highlight : "transparent", borderRadius: 6 }}
          >
            {title}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginBottom: 18 }}>
            <View style={{ backgroundColor: p.chip, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
              <Text style={{ fontFamily: FONT, color: p.chipText, fontSize: 12, fontWeight: "700" }}>✨ {s.writtenWithAi}</Text>
            </View>
            <Text style={{ fontFamily: FONT, color: p.textMuted, fontSize: 13 }}>{s.wordCount(story.wordCount)}</Text>
          </View>
          {paragraphs.map((para, pi) => {
            const start = offsets[pi];
            const parts = cloud ? [para] : splitSentences(para);
            return (
              <Text
                key={pi}
                onLayout={(e) => (paraY.current[pi] = e.nativeEvent.layout.y)}
                style={{ fontFamily: FONT, fontSize, lineHeight: Math.round(fontSize * 1.6), color: p.text, marginBottom: Math.round(fontSize * 0.9) }}
              >
                {parts.map((sent, si) => (
                  <Text key={si} style={(cloud ? currentPara === pi : start + si === current) ? { backgroundColor: p.highlight, borderRadius: 4 } : undefined}>
                    {sent}
                    {si < parts.length - 1 ? " " : ""}
                  </Text>
                ))}
              </Text>
            );
          })}
          {/* A soft closing ornament so the story feels finished, like the last page of a picture book. */}
          <View accessibilityRole="text" accessibilityLabel={s.theEnd} style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm, marginTop: SPACE.xs }}>
            <View style={{ flex: 1, height: StyleSheet.hairlineWidth * 2, backgroundColor: p.accent, opacity: 0.3 }} />
            <Text accessible={false} style={{ fontFamily: FONT, ...TYPE.callout, color: p.accent, fontStyle: "italic" }}>
              ✦ {s.theEnd} ✦
            </Text>
            <View style={{ flex: 1, height: StyleSheet.hairlineWidth * 2, backgroundColor: p.accent, opacity: 0.3 }} />
          </View>
        </Panel>
      </View>

      <Button p={p} kind="secondary" icon="arrow-forward-circle-outline" title={s.continueStory} onPress={onContinue} />

      <Button p={p} kind="secondary" icon="moon" title={s.routine} onPress={onRoutine} />

      {pdfGate ? (
        <ParentalGate p={p} s={s} onPass={() => void sharePdf()} onCancel={() => setPdfGate(false)} />
      ) : (
        <Button p={p} kind="secondary" icon="share-outline" title={pdfError ? s.pdfFailed : s.sharePdf} loading={pdfBusy} onPress={() => setPdfGate(true)} />
      )}

      <View style={{ flexDirection: "row", gap: 12 }}>
        <Button p={p} kind="secondary" icon="flag-outline" title={reported ? s.reportThanks : s.report} disabled={reported} onPress={() => setReporting(true)} style={{ flex: 1 }} />
        <Button p={p} icon="sparkles" title={s.newStory} onPress={onNew} style={{ flex: 1 }} />
      </View>

      <Modal visible={reporting} transparent animationType="fade" onRequestClose={() => setReporting(false)}>
        <Pressable accessibilityLabel={s.cancel} onPress={() => setReporting(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 20 }}>
          <Pressable onPress={() => {}} style={{ maxWidth: 480, width: "100%", alignSelf: "center" }}>
            <Panel p={p} style={{ gap: 10, backgroundColor: p.mode === "light" ? "#FFFFFF" : p.mode === "dark" ? "#1C1C1E" : "#1E150E" }}>
              <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 20, fontWeight: "700", color: p.text, marginBottom: 6 }}>
                {s.reportTitle}
              </Text>
              {(Object.keys(s.reportReasons) as (keyof Strings["reportReasons"])[]).map((r) => (
                <Button
                  key={r}
                  p={p}
                  kind="secondary"
                  title={s.reportReasons[r]}
                  onPress={() => {
                    // Report the stored text, which still has {{CHILD}} instead of the real name.
                    void reportStory({ reason: r, title: story.title, paragraphs: story.paragraphs, language: story.language });
                    setReported(true);
                    setReporting(false);
                  }}
                />
              ))}
              <Button p={p} kind="plain" title={s.cancel} onPress={() => setReporting(false)} />
            </Panel>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function StoryMeta({ p, s, story }: { p: Palette; s: Strings; story: SavedStory }) {
  return (
    <Body p={p} style={{ color: p.textMuted, fontSize: 14 }}>
      {`${story.chapter && story.chapter > 1 ? `${s.part(story.chapter)} · ` : ""}${s.lengths[story.length]} · ${s.years(story.age)} · ${s.wordCount(story.wordCount)}`}
    </Body>
  );
}

/**
 * Sends each reading unit to the voice buildReadingUnits chose: names go to the
 * device voice, everything else to the cloud voice.
 */
function routeByVoice(units: { text: string; voice: "cloud" | "device" }[], cloud: SpeechEngine, device: SpeechEngine): SpeechEngine {
  const onDevice = new Set(units.filter((u) => u.voice === "device").map((u) => u.text));
  let last: SpeechEngine = cloud;
  return {
    speak(text, o) {
      last = onDevice.has(text) ? device : cloud;
      last.speak(text, o);
    },
    async stop() {
      await Promise.all([cloud.stop(), device.stop()]);
    },
    pause: () => last.pause?.() ?? false,
    resume: () => last.resume?.() ?? false,
    prefetch: (t: string) => (onDevice.has(t) ? undefined : cloud.prefetch?.(t)),
    setVolume: (v: number) => {
      cloud.setVolume?.(v);
      device.setVolume?.(v);
    },
  };
}
