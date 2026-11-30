import { useMemo, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Body, Button, ErrorText, FONT, Panel, ToggleRow } from "../components/ui";
import type { Strings } from "../i18n";
import type { Palette } from "../theme";

/** Parental gate: a multiplication question written in words, hard for young children. */
export function ParentalGate({ p, s, onPass, onCancel }: { p: Palette; s: Strings; onPass: () => void; onCancel?: () => void }) {
  const [a, b] = useMemo(() => [3 + Math.floor(Math.random() * 7), 3 + Math.floor(Math.random() * 7)], []);
  const [answer, setAnswer] = useState("");
  const [wrong, setWrong] = useState(false);
  const submit = () => {
    if (Number(answer.trim()) === a * b) onPass();
    else {
      setWrong(true);
      setAnswer("");
    }
  };
  return (
    <Panel p={p}>
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 28, fontWeight: "700", color: p.text, marginBottom: 8 }}>
        {s.gateTitle}
      </Text>
      <Body p={p}>{s.gateBody(s.numbers[a], s.numbers[b])}</Body>
      <TextInput
        accessibilityLabel={s.gateBody(s.numbers[a], s.numbers[b])}
        value={answer}
        onChangeText={(t) => {
          setAnswer(t.replace(/[^0-9]/g, ""));
          setWrong(false);
        }}
        onSubmitEditing={submit}
        keyboardType="number-pad"
        maxLength={3}
        style={{ fontFamily: FONT, marginTop: 16, minHeight: 50, borderRadius: 12, backgroundColor: p.field, color: p.text, paddingHorizontal: 14, fontSize: 20 }}
      />
      <ErrorText p={p}>{wrong ? s.gateWrong : null}</ErrorText>
      <View style={{ flexDirection: "row", gap: 12, marginTop: 16 }}>
        {onCancel && <Button p={p} kind="secondary" title={s.cancel} onPress={onCancel} style={{ flex: 1 }} />}
        <Button p={p} title={s.gateSubmit} onPress={submit} disabled={!answer} style={{ flex: 1 }} />
      </View>
    </Panel>
  );
}

export function AiConsent({
  p,
  s,
  onAgree,
  crashReports,
  onCrashReports,
}: {
  p: Palette;
  s: Strings;
  onAgree: () => void;
  /** First-run choice for anonymous crash reports (on by default, PM decision). */
  crashReports: boolean;
  onCrashReports: (b: boolean) => void;
}) {
  return (
    <Panel p={p}>
      <Text style={{ fontSize: 44, textAlign: "center" }} accessible={false}>
        ✨📖
      </Text>
      <Text accessibilityRole="header" style={{ fontFamily: FONT, fontSize: 26, fontWeight: "700", color: p.text, marginVertical: 10, textAlign: "center" }}>
        {s.consentTitle}
      </Text>
      <Body p={p}>{s.consentBody}</Body>
      <Body p={p} style={{ marginTop: 12, color: p.textMuted, fontSize: 14 }}>
        {s.privacyBody}
      </Body>
      <View style={{ marginTop: 16 }}>
        <ToggleRow p={p} label={s.consentCrash} value={crashReports} onChange={onCrashReports} />
      </View>
      <Button p={p} title={s.consentAgree} onPress={onAgree} style={{ marginTop: 20 }} />
    </Panel>
  );
}
