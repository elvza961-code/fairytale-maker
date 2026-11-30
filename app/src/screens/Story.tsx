import * as Speech from "expo-speech";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, Text, View, type LayoutChangeEvent, type ScrollViewInstance } from "react-native";
import { reportStory } from "../api";
import { Body, Button, Chip, FONT, IconButton, Panel } from "../components/ui";
import { VOICE_LANG, type Strings } from "../i18n";
import { createCloudEngine } from "../cloudVoice";
import { cloudUnits, fullyOffline, offlineMap } from "../offlineMatch";
import { shareStoryPdf } from "../sharePdf";
import { ParentalGate } from "./Gate";
import { FavouriteButton } from "./FavouriteButton";
import type { OfflineState } from "./Library";
import { ReadAloud, splitSentences, startSleepTimer, type PlayerState, type SpeechEngine } from "../readAloud";
import { personalise, storyThemes, type SavedStory } from "../story";
import type { Palette } from "../theme";

const expoEngine: SpeechEngine = {
  speak: (text, o) => Speech.speak(text, { language: o.language, rate: o.rate, volume: o.volume, onDone: o.onDone, onStopped: o.onStopped, onError: o.onError as () => void }),
  stop: () => Speech.stop(),
};

const TIMERS = [0, 5, 10, 15];

export function StoryScreen({
  p,
  s,
  story,
  childName,
  bedtime,
  rate,
  cloudVoice,
  textScale,
  onTextScale,
  onBedtime,
  onNew,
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
  childName: string;
  bedtime: boolean;
  rate: number;
  cloudVoice: boolean;
  textScale: number;
  onTextScale: (n: number) => void;
  onBedtime: (b: boolean) => void;
  onNew: () => void;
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
  const title = personalise(story.title, childName, story.language);
  const paragraphs = useMemo(() => story.paragraphs.map((x) => personalise(x, childName, story.language)), [story, childName]);
  // Saved offline audio lets the soothing voice play with no server at all.
  const units = useMemo(() => cloudUnits(title, paragraphs), [title, paragraphs]);
  const offline = useMemo(() => offlineMap(story.offlineAudio, units), [story.offlineAudio, units]);
  const cloud = cloudVoice || fullyOffline(story.offlineAudio, units);

  // Reading units: title first. The cloud voice reads whole paragraphs (fewer, smoother
  // requests); the device voice reads sentence by sentence. offsets[i] = first unit of paragraph i.
  const { sentences, offsets } = useMemo(() => {
    const out: string[] = [title];
    const offs: number[] = [];
    for (const para of paragraphs) {
      offs.push(out.length);
      if (cloud) out.push(para);
      else out.push(...splitSentences(para));
    }
    return { sentences: out, offsets: offs };
  }, [title, paragraphs, cloud]);

  // Bedtime mode reads 15% slower.
  const effectiveRate = rate * (bedtime ? 0.85 : 1);
  const [player, setPlayer] = useState<PlayerState>({ status: "idle", index: 0, total: sentences.length, volume: 1 });
  const ctl = useRef<ReadAloud | null>(null);
  const [timer, setTimer] = useState(0);
  const cancelTimer = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!story.tts) return;
    const engine = cloud ? createCloudEngine(story.language, title, expoEngine, offline) : expoEngine;
    const r = new ReadAloud(engine, sentences, { language: VOICE_LANG[story.language], rate: effectiveRate, onChange: setPlayer });
    ctl.current = r;
    setPlayer(r.snapshot);
    return () => {
      // Leaving the screen or opening another story stops the old audio (UAT T7).
      r.dispose();
      cancelTimer.current?.();
      ctl.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.id, story.tts, sentences, cloud, offline]);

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
  const [reported, setReported] = useState(false);

  const fontSize = Math.round(19 * textScale);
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
          <Text
            accessibilityRole="header"
            style={{ fontFamily: FONT, fontSize: Math.round(30 * textScale), lineHeight: Math.round(36 * textScale), fontWeight: "800", color: p.text, backgroundColor: current === 0 ? p.highlight : "transparent", borderRadius: 6 }}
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
                style={{ fontFamily: FONT, fontSize, lineHeight: Math.round(fontSize * 1.55), color: p.text, marginBottom: Math.round(fontSize * 0.9) }}
              >
                {parts.map((sent, si) => (
                  <Text key={si} style={start + si === current ? { backgroundColor: p.highlight, borderRadius: 4 } : undefined}>
                    {sent}
                    {si < parts.length - 1 ? " " : ""}
                  </Text>
                ))}
              </Text>
            );
          })}
        </Panel>
      </View>

      <Button p={p} kind="secondary" icon="moon" title={s.routine} onPress={onRoutine} />

      {pdfGate ? (
        <ParentalGate p={p} s={s} onPass={() => void sharePdf()} onCancel={() => setPdfGate(false)} />
      ) : (
        <Button p={p} kind="secondary" icon="share-outline" title={pdfError ? s.pdfFailed : s.sharePdf} loading={pdfBusy} onPress={() => setPdfGate(true)} />
      )}

      <View style={{ flexDirection: "row", gap: 12 }}>
        <Button p={p} kind="plain" icon="flag-outline" title={reported ? s.reportThanks : s.report} disabled={reported} onPress={() => setReporting(true)} style={{ flex: 1 }} />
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
      {`${s.lengths[story.length]} · ${s.years(story.age)} · ${s.wordCount(story.wordCount)}`}
    </Body>
  );
}
