import { Component, type ReactNode } from "react";
import { Text, View } from "react-native";
import { Body, Button, FONT, Panel } from "../components/ui";
import { reportCrash } from "../crashReport";
import type { Strings } from "../i18n";
import { SPACE, TYPE, type Palette } from "../theme";

/** Catches a screen that fails to draw, reports it (if allowed) and offers a gentle way back. */
export class CrashBoundary extends Component<{ p: Palette; s: Strings; onReset: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    reportCrash(error, "render");
  }
  render() {
    const { p, s } = this.props;
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ paddingTop: 40 }}>
        <Panel p={p} style={{ alignItems: "center", gap: SPACE.sm }}>
          <Text accessible={false} style={{ fontSize: 44 }}>
            🌙
          </Text>
          <Text accessibilityRole="header" style={{ fontFamily: FONT, ...TYPE.title, color: p.text, textAlign: "center" }}>
            {s.crashTitle}
          </Text>
          <Body p={p} style={{ color: p.textMuted, textAlign: "center" }}>
            {s.crashBody}
          </Body>
          <Button
            p={p}
            title={s.back}
            icon="home-outline"
            onPress={() => {
              this.setState({ failed: false });
              this.props.onReset();
            }}
            style={{ alignSelf: "stretch" }}
          />
        </Panel>
      </View>
    );
  }
}
