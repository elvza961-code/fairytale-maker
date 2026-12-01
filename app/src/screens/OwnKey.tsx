import { useEffect, useState } from "react";
import { Linking, Text, TextInput, View } from "react-native";
import { Body, Button, Chip, ErrorText, FONT, Label } from "../components/ui";
import { isProvider, KeyError, PROVIDER_IDS, PROVIDERS, testKey, type ProviderId } from "../directAi";
import type { Strings } from "../i18n";
import { deleteKey, getKey, keysPersist, maskKey, saveKey } from "../keys";
import type { Palette } from "../theme";

type Status = { kind: "idle" } | { kind: "testing" } | { kind: "ok" } | { kind: "saved" } | { kind: "error"; text: string };

/**
 * "Your own AI key", inside the grown-ups panel. The key is written to secure storage only;
 * settings keep just the company and model. The key is never shown again in full.
 */
export function OwnKeyPanel({
  p,
  s,
  ownAi,
  onOwnAi,
}: {
  p: Palette;
  s: Strings;
  ownAi: { provider: string; model: string } | null;
  onOwnAi: (v: { provider: string; model: string } | null) => void;
}) {
  const [provider, setProvider] = useState<ProviderId>(ownAi && isProvider(ownAi.provider) ? ownAi.provider : "openai");
  const [model, setModel] = useState(ownAi?.model ?? "");
  const [input, setInput] = useState("");
  const [stored, setStored] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const info = PROVIDERS[provider];
  const active = ownAi?.provider === provider && !!stored;

  useEffect(() => {
    let live = true;
    setInput("");
    setStatus({ kind: "idle" });
    void getKey(provider).then((k) => live && setStored(k ? maskKey(k) : null));
    return () => {
      live = false;
    };
  }, [provider]);

  const problem = (e: unknown) => (e instanceof KeyError ? s.keyErrors[e.problem] : s.keyErrors.provider_error);

  const save = async () => {
    const k = input.trim();
    if (!k) return;
    await saveKey(provider, k);
    setInput("");
    setStored(maskKey(k));
    onOwnAi({ provider, model: model.trim() });
    setStatus({ kind: "saved" });
  };

  const test = async () => {
    const k = input.trim() || (await getKey(provider));
    if (!k) return;
    setStatus({ kind: "testing" });
    try {
      await testKey(provider, k, model.trim() || undefined);
      setStatus({ kind: "ok" });
    } catch (e) {
      setStatus({ kind: "error", text: problem(e) });
    }
  };

  const remove = async () => {
    await deleteKey(provider);
    setStored(null);
    setInput("");
    if (ownAi?.provider === provider) onOwnAi(null);
    setStatus({ kind: "idle" });
  };

  const field = { fontFamily: FONT, minHeight: 50, borderRadius: 12, backgroundColor: p.field, color: p.text, paddingHorizontal: 14, fontSize: 16 } as const;

  return (
    <View style={{ gap: 10 }}>
      <Label p={p} hint={s.ownKeyHint}>
        {s.ownKey}
      </Label>
      {!keysPersist && <Body p={p} style={{ color: p.textMuted, fontSize: 14 }}>{s.ownKeyWebHint}</Body>}
      <Text accessibilityLiveRegion="polite" style={{ fontFamily: FONT, fontSize: 15, color: ownAi ? p.text : p.textMuted }}>
        {ownAi && isProvider(ownAi.provider) ? s.ownKeyActive(PROVIDERS[ownAi.provider].label, active && stored ? stored : "") : s.ownKeyNone}
      </Text>

      <Text style={{ fontFamily: FONT, fontSize: 15, fontWeight: "600", color: p.text }}>{s.ownKeyProvider}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={s.ownKeyProvider} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {PROVIDER_IDS.map((id) => (
          <Chip key={id} p={p} label={PROVIDERS[id].label} selected={provider === id} onPress={() => setProvider(id)} />
        ))}
      </View>

      <TextInput
        accessibilityLabel={s.ownKeyLabel}
        value={input}
        onChangeText={(t) => {
          setInput(t);
          setStatus({ kind: "idle" });
        }}
        placeholder={stored ?? s.ownKeyPlaceholder}
        placeholderTextColor={p.textMuted}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        importantForAutofill="no"
        style={field}
      />
      <TextInput
        accessibilityLabel={s.ownKeyModel}
        value={model}
        onChangeText={setModel}
        onEndEditing={() => active && onOwnAi({ provider, model: model.trim() })}
        placeholder={`${s.ownKeyModel}: ${info.defaultModel}`}
        placeholderTextColor={p.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        style={field}
      />

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button p={p} title={s.save} onPress={() => void save()} disabled={!input.trim()} style={{ flexGrow: 1 }} />
        <Button
          p={p}
          kind="secondary"
          title={status.kind === "testing" ? s.ownKeyTesting : s.ownKeyTest}
          onPress={() => void test()}
          disabled={status.kind === "testing" || (!input.trim() && !stored)}
          style={{ flexGrow: 1 }}
        />
      </View>
      {status.kind === "ok" || status.kind === "saved" ? (
        <Text accessibilityLiveRegion="polite" style={{ fontFamily: FONT, fontSize: 15, color: p.accent }}>
          {status.kind === "ok" ? s.ownKeyOk : s.ownKeySaved}
        </Text>
      ) : null}
      <ErrorText p={p}>{status.kind === "error" ? status.text : null}</ErrorText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button p={p} kind="plain" icon="open-outline" title={s.ownKeyGet} onPress={() => void Linking.openURL(info.keyUrl)} />
        {stored && <Button p={p} kind="plain" icon="trash-outline" title={s.ownKeyRemove} onPress={() => void remove()} />}
      </View>
    </View>
  );
}
