import * as Speech from "expo-speech";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, type LayoutChangeEvent, type ScrollViewInstance } from "react-native";
import { reportStory } from "../api";
import { Body, Button, Chip, FONT, IconButton, Panel } from "../components/ui";
import { VOICE_LANG, type Strings } from "../i18n";
import { createCloudEngine } from "../cloudVoice";
import { ReadAloud, splitSentences, startSleepTimer, type PlayerState, type SpeechEngine } from "../readAloud";
import { personalise, storyThemes, type SavedStory } from "../story";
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
}) {
  const title = personalise(story.title, childName, story.language);
  const paragraphs = useMemo(() => story.paragraphs.map((x) => personalise(x, childName, story.language)), [story, childName]);

  // Reading units: title first. The cloud voice reads whole paragraphs (fewer, smoother
  // requests); the device voice reads sentence by sentence. offsets[i] = first unit of paragraph i.
  const { sentences, offsets } = useMemo(() => {
    const out: string[] = [title];
    const offs: number[] = [];
    for (const para of paragraphs) {
      offs.push(out.length);
      if (cloudVoice) out.push(para);
      else out.push(...splitSentences(para));
    }
    return { sentences: out, offsets: offs };
  }, [title, paragraphs, cloudVoice]);

  // Bedtime mode reads 15% slower.
  const effectiveRate = rate * (bedtime ? 0.85 : 1);
  const [player, setPlayer] = useState<PlayerState>({ status: "idle", index: 0, total: sentences.length, volume: 1 });
  const ctl = useRef<ReadAloud | null>(null);
  const [timer, setTimer] = useState(0);
  const cancelTimer = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!story.tts) return;
    const engine = cloudVoice ? createCloudEngine(story.language, title, expoEngine) : expoEngine;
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
  }, [story.id, story.tts, sentences, cloudVoice]);

  useEffect(() => ctl.current?.setRate(effectiveRate), [effectiveRate]);
  useEffect(() => onReadingChange(player.status === "playing"), [player.status, onReadingChange]);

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

  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);

  const fontSize = Math.round(TYPE.story.fontSize * textScale);
  const playing = player.status === "playing";

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <IconButton p={p} icon="chevron-back" label={s.back} onPress={onNew} />
        <View style={{ flex: 1 }} />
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
          <Text style={{ fontFamily: FONT, color: p.textMuted, fontSize: 13 }}>
            {cloudVoice ? `🎙 ${s.voiceCloud}` : `🔈 ${s.voiceDevice}`}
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
            style={{ fontFamily: FONT, fontSize: Math.round(TYPE.storyTitle.fontSize * textScale), lineHeight: Math.round(TYPE.storyTitle.lineHeight * textScale), fontWeight: "800", letterSpacing: TYPE.storyTitle.letterSpacing, color: p.text, backgroundColor: current === 0 ? p.highlight : "transparent", borderRadius: 6 }}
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
            const parts = cloudVoice ? [para] : splitSentences(para);
            return (
              <Text
                key={pi}
                onLayout={(e) => (paraY.current[pi] = e.nativeEvent.layout.y)}
                style={{ fontFamily: FONT, fontSize, lineHeight: Math.round(fontSize * 1.6), color: p.text, marginBottom: Math.round(fontSize * 0.9) }}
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
      {`${s.lengths[story.length]} · ${s.years(story.age)} · ${s.wordCount(story.wordCount)}`}
    </Body>
  );
}
