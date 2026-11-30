import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Text, TextInput, View } from "react-native";
import { Body, Button, Chip, ErrorText, FONT, IconButton, Label, Panel, Segmented, ToggleRow } from "../components/ui";
import type { Strings } from "../i18n";
import { LENGTH_PAGES, LESSONS, MAX_AGE, MAX_LESSONS, MAX_THEMES, MIN_AGE, normaliseTheme, validateCustomTheme, validateForm, type FormError, type Lesson, type StoryForm, type StoryLength } from "../story";
import type { Palette } from "../theme";

export function Home({
  p,
  s,
  form,
  onChange,
  onCreate,
  onSettings,
  limitPanel,
}: {
  p: Palette;
  s: Strings;
  form: StoryForm;
  onChange: (f: StoryForm) => void;
  onCreate: () => void;
  onSettings: () => void;
  /** Shown instead of Create when tonight's story limit is reached. */
  limitPanel?: React.ReactNode;
}) {
  const [touched, setTouched] = useState(false);
  const [custom, setCustom] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const errors = validateForm(form);
  const show = (e: FormError) => (touched && errors.includes(e) ? s.errors[e] : null);
  const set = (patch: Partial<StoryForm>) => onChange({ ...form, ...patch });

  const ages = Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, i) => i + MIN_AGE);
  const has = (t: string) => form.themes.some((x) => x.toLowerCase() === t.toLowerCase());
  const toggleTheme = (t: string) => {
    if (has(t)) set({ themes: form.themes.filter((x) => x.toLowerCase() !== t.toLowerCase()) });
    else if (form.themes.length < MAX_THEMES) set({ themes: [...form.themes, t] });
    else setCustomError(s.maxThemes);
  };
  const addCustom = () => {
    const t = normaliseTheme(custom);
    if (!t) return;
    const err = validateCustomTheme(t);
    if (err) return setCustomError(s.errors[err]);
    if (form.themes.length >= MAX_THEMES) return setCustomError(s.maxThemes);
    setCustomError(null);
    setCustom("");
    if (!has(t)) set({ themes: [...form.themes, t] });
  };
  const toggleLesson = (l: Lesson) =>
    set({ lessons: form.lessons.includes(l) ? form.lessons.filter((x) => x !== l) : form.lessons.length < MAX_LESSONS ? [...form.lessons, l] : form.lessons });
  const customThemes = form.themes.filter((t) => !s.chips.some((c) => c.toLowerCase() === t.toLowerCase()));
  const field = { fontFamily: FONT, minHeight: 50, borderRadius: 12, backgroundColor: p.field, color: p.text, paddingHorizontal: 14, fontSize: 17 } as const;

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 4, marginBottom: 2, gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 34, fontWeight: "800", color: p.text, letterSpacing: -0.5 }}>
            {s.appName}
          </Text>
          <Body p={p} style={{ color: p.textMuted }}>
            {s.tagline}
          </Body>
        </View>
        <IconButton p={p} icon="settings-outline" label={s.settings} onPress={onSettings} />
      </View>

      <Panel p={p} style={{ gap: 20 }}>
        <View>
          <Label p={p} hint={s.childNameHint}>
            {s.childName}
          </Label>
          <TextInput
            accessibilityLabel={s.childName}
            value={form.childNames[0] ?? ""}
            onChangeText={(t) => set({ childNames: [t.slice(0, 20), ...form.childNames.slice(1)] })}
            placeholder={s.childNamePlaceholder}
            placeholderTextColor={p.textMuted}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={20}
            style={field}
          />
          {form.childNames.length > 1 ? (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10, alignItems: "center" }}>
              <TextInput
                accessibilityLabel={s.siblingName}
                value={form.childNames[1]}
                onChangeText={(t) => set({ childNames: [form.childNames[0] ?? "", t.slice(0, 20)] })}
                placeholder={s.siblingPlaceholder}
                placeholderTextColor={p.textMuted}
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={20}
                style={[field, { flex: 1, minWidth: 0 }]}
              />
              <IconButton p={p} icon="close" label={s.removeSibling} onPress={() => set({ childNames: [form.childNames[0] ?? ""] })} />
            </View>
          ) : (
            <Button p={p} kind="plain" icon="add" title={s.addSibling} onPress={() => set({ childNames: [form.childNames[0] ?? "", ""] })} style={{ alignSelf: "flex-start", minHeight: 48, paddingHorizontal: 0 }} />
          )}
          <ErrorText p={p}>{show("name")}</ErrorText>
        </View>

        <View>
          <Label p={p} hint={s.ageHint}>
            {s.age}
          </Label>
          <View accessibilityRole="radiogroup" accessibilityLabel={s.age} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {ages.map((a) => (
              <Chip key={a} p={p} label={String(a)} a11y={s.years(a)} selected={form.age === a} onPress={() => set({ age: a })} />
            ))}
          </View>
          <ErrorText p={p}>{show("age")}</ErrorText>
        </View>

        <View>
          <Label p={p} hint={s.themeHint}>
            {s.theme}
          </Label>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {s.chips.map((c) => (
              <Chip key={c} p={p} label={c} selected={has(c)} onPress={() => toggleTheme(c)} />
            ))}
            {customThemes.map((c) => (
              <Chip key={c} p={p} label={`${c}  ✕`} a11y={s.removeTheme(c)} selected onPress={() => toggleTheme(c)} />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <TextInput
              accessibilityLabel={s.themePlaceholder}
              value={custom}
              onChangeText={(t) => {
                setCustom(t.slice(0, 40));
                setCustomError(null);
              }}
              onSubmitEditing={addCustom}
              placeholder={s.themePlaceholder}
              placeholderTextColor={p.textMuted}
              maxLength={40}
              returnKeyType="done"
              style={[field, { flex: 1, minWidth: 0, width: "100%" }]}
            />
            <Button p={p} kind="secondary" icon="add" title="" label={s.addTheme} onPress={addCustom} disabled={!custom.trim()} style={{ width: 50 }} />
          </View>
          <ErrorText p={p}>{customError ?? show("theme") ?? show("themeLetters")}</ErrorText>
        </View>

        <View>
          <Label p={p}>{s.length}</Label>
          <Segmented<StoryLength>
            p={p}
            label={s.length}
            value={form.length}
            onChange={(length) => set({ length })}
            options={(["short", "medium", "long"] as const).map((v) => ({ value: v, label: s.lengths[v] }))}
          />
          {form.length ? (
            <Text style={{ fontFamily: FONT, color: p.textMuted, fontSize: 14, marginTop: 8, textAlign: "center" }}>{s.pages(LENGTH_PAGES[form.length])}</Text>
          ) : null}
          <ErrorText p={p}>{show("length")}</ErrorText>
        </View>

        <View>
          <Label p={p} hint={s.lessonHint}>
            {s.lesson}
          </Label>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {LESSONS.map((l) => (
              <Chip key={l} p={p} label={s.lessons[l]} selected={form.lessons.includes(l)} onPress={() => toggleLesson(l)} />
            ))}
          </View>
        </View>

        <ToggleRow p={p} label={s.tts} hint={s.ttsHint} value={form.tts} onChange={(tts) => set({ tts })} />

        <View>
          {limitPanel ?? <Button
            p={p}
            title={s.create}
            icon="sparkles"
            onPress={() => {
              setTouched(true);
              if (errors.length === 0) onCreate();
            }}
            disabled={touched && errors.length > 0}
          />}
        </View>
      </Panel>
    </View>
  );
}

/** Shown within a frame of tapping Create (UAT G4). */
export function Writing({ p, s }: { p: Palette; s: Strings }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  return (
    <Panel p={p} style={{ alignItems: "center", paddingVertical: 40 }}>
      <Animated.Text accessible={false} style={{ fontSize: 64, transform: [{ scale }] }}>
        📖
      </Animated.Text>
      <Text accessibilityLiveRegion="polite" accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 22, fontWeight: "700", color: p.text, marginTop: 16 }}>
        {s.writing}
      </Text>
      <Body p={p} style={{ color: p.textMuted, textAlign: "center", marginTop: 6 }}>
        {s.writingHint}
      </Body>
    </Panel>
  );
}

export function GenerationError({ p, s, kind, onRetry, onBack }: { p: Palette; s: Strings; kind: "offline" | "unsafe" | "rate_limited" | "failed" | "invalid"; onRetry: () => void; onBack: () => void }) {
  const [title, body, emoji] =
    kind === "unsafe" ? [s.unsafe, s.unsafeBody, "🌈"] : kind === "rate_limited" ? [s.rateLimited, s.rateLimitedBody, "☕️"] : kind === "offline" ? [s.oops, s.offline, "📡"] : [s.oops, s.oopsBody, "🦉"];
  return (
    <Panel p={p} style={{ alignItems: "center", paddingVertical: 32 }}>
      <Text accessible={false} style={{ fontSize: 56 }}>
        {emoji}
      </Text>
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 22, fontWeight: "700", color: p.text, marginTop: 12, textAlign: "center" }}>
        {title}
      </Text>
      <Body p={p} style={{ color: p.textMuted, textAlign: "center", marginTop: 6 }}>
        {body}
      </Body>
      <View style={{ flexDirection: "row", gap: 12, marginTop: 20, alignSelf: "stretch" }}>
        <Button p={p} kind="secondary" title={s.back} onPress={onBack} style={{ flex: 1 }} />
        {kind !== "unsafe" && kind !== "rate_limited" && <Button p={p} title={s.retry} icon="refresh" onPress={onRetry} style={{ flex: 1 }} />}
      </View>
    </Panel>
  );
}
