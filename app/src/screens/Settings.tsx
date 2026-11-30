import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Body, Button, Chip, FONT, Label, Panel, Segmented, ToggleRow } from "../components/ui";
import type { Strings } from "../i18n";
import { SPEEDS, speedFromRate, type Speed } from "../storage";
import type { Language, Scene } from "../story";
import type { Palette } from "../theme";
import { LIMIT_OPTIONS, type NightlyLimit } from "../usageCap";
import { ParentalGate } from "./Gate";

export function Settings({
  p,
  s,
  language,
  bedtime,
  rate,
  serverUrl,
  background,
  voice,
  onVoice,
  onBackground,
  storyCount,
  onLanguage,
  onBedtime,
  onRate,
  onServerUrl,
  onDeleteAll,
  nightlyLimit,
  onNightlyLimit,
  routineAfterStory,
  onRoutineAfterStory,
  crashReports,
  onCrashReports,
}: {
  p: Palette;
  s: Strings;
  language: Language;
  bedtime: boolean;
  rate: number;
  serverUrl: string;
  background: "auto" | Scene;
  voice: "cloud" | "device";
  onVoice: (v: "cloud" | "device") => void;
  onBackground: (b: "auto" | Scene) => void;
  storyCount: number;
  onLanguage: (l: Language) => void;
  onBedtime: (b: boolean) => void;
  onRate: (r: number) => void;
  onServerUrl: (u: string) => void;
  onDeleteAll: () => void;
  nightlyLimit: number;
  onNightlyLimit: (n: number) => void;
  routineAfterStory: boolean;
  onRoutineAfterStory: (b: boolean) => void;
  crashReports: boolean;
  onCrashReports: (b: boolean) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [gate, setGate] = useState<"closed" | "asking" | "open">("closed");
  const [url, setUrl] = useState(serverUrl);
  return (
    <View style={{ gap: 14 }}>
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 34, fontWeight: "800", color: p.text, paddingHorizontal: 4 }}>
        {s.settings}
      </Text>
      <Panel p={p} style={{ gap: 22 }}>
        <View>
          <Label p={p}>{s.language}</Label>
          <Segmented<Language> p={p} label={s.language} value={language} onChange={onLanguage} options={(["en", "sv"] as const).map((l) => ({ value: l, label: s.languages[l] }))} />
        </View>
        <View>
          <Label p={p}>{s.speed}</Label>
          <Segmented<Speed>
            p={p}
            label={s.speed}
            value={speedFromRate(rate)}
            onChange={(v) => onRate(SPEEDS[v])}
            options={(["slow", "medium", "fast"] as const).map((v) => ({ value: v, label: s.speeds[v] }))}
          />
        </View>
        <View>
          <Label p={p} hint={s.voiceHint}>
            {s.voice}
          </Label>
          <Segmented<"cloud" | "device">
            p={p}
            label={s.voice}
            value={voice}
            onChange={onVoice}
            options={(["cloud", "device"] as const).map((v) => ({ value: v, label: s.voices[v] }))}
          />
        </View>
        <View>
          <Label p={p}>{s.background}</Label>
          <View accessibilityRole="radiogroup" accessibilityLabel={s.background} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(["auto", "meadow", "space", "sea", "castle", "forest"] as const).map((b) => (
              <Chip key={b} p={p} label={s.backgrounds[b]} selected={background === b} onPress={() => onBackground(b)} />
            ))}
          </View>
        </View>
        <ToggleRow p={p} label={s.bedtime} hint={s.bedtimeHint} value={bedtime} onChange={onBedtime} />
        <ToggleRow p={p} label={s.routineAfterStory} hint={s.routineAfterStoryHint} value={routineAfterStory} onChange={onRoutineAfterStory} />
      </Panel>

      <Panel p={p} style={{ gap: 10 }}>
        <Label p={p}>{s.privacy}</Label>
        <Body p={p} style={{ color: p.textMuted, fontSize: 15 }}>
          {s.privacyBody}
        </Body>
      </Panel>

      {gate === "asking" ? (
        <ParentalGate p={p} s={s} onPass={() => setGate("open")} onCancel={() => setGate("closed")} />
      ) : gate === "closed" ? (
        <Button p={p} kind="secondary" icon="lock-closed-outline" title={s.grownUps} onPress={() => setGate("asking")} />
      ) : (
        <Panel p={p} style={{ gap: 16 }}>
          <View>
            <Label p={p} hint={s.nightlyLimitHint}>
              {s.nightlyLimit}
            </Label>
            <Segmented<string>
              p={p}
              label={s.nightlyLimit}
              value={String((LIMIT_OPTIONS as readonly number[]).includes(nightlyLimit) ? nightlyLimit : 0)}
              onChange={(v) => onNightlyLimit(Number(v) as NightlyLimit)}
              options={LIMIT_OPTIONS.map((n) => ({ value: String(n), label: n === 0 ? s.noLimit : String(n) }))}
            />
          </View>
          <ToggleRow p={p} label={s.crashReports} hint={s.crashReportsHint} value={crashReports} onChange={onCrashReports} />
          <View>
            <Label p={p} hint={s.serverUrlHint}>
              {s.serverUrl}
            </Label>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                accessibilityLabel={s.serverUrl}
                value={url}
                onChangeText={setUrl}
                placeholder="https://"
                placeholderTextColor={p.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={{ flex: 1, fontFamily: FONT, minHeight: 50, borderRadius: 12, backgroundColor: p.field, color: p.text, paddingHorizontal: 14, fontSize: 16 }}
              />
              <Button p={p} title={s.save} onPress={() => onServerUrl(url.trim())} disabled={url.trim() === serverUrl} />
            </View>
          </View>
          {confirm ? (
            <>
              <Body p={p}>{s.deleteAllConfirm}</Body>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <Button p={p} kind="secondary" title={s.cancel} onPress={() => setConfirm(false)} style={{ flex: 1 }} />
                <Button
                  p={p}
                  kind="danger"
                  title={s.delete}
                  onPress={() => {
                    onDeleteAll();
                    setConfirm(false);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          ) : (
            <Button p={p} kind="danger" icon="trash-outline" title={s.deleteAll} disabled={storyCount === 0} onPress={() => setConfirm(true)} />
          )}
        </Panel>
      )}
    </View>
  );
}
