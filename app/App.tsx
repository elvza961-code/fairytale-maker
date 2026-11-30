import { Ionicons } from "@expo/vector-icons";
import { getLocales } from "expo-localization";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useColorScheme, View, type ScrollViewInstance } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, requestStory, serverHasVoice, setServerUrl, type ApiErrorKind } from "./src/api";
import { Background } from "./src/components/Background";
import { FONT } from "./src/components/ui";
import { STRINGS } from "./src/i18n";
import { GenerationError, Home, Writing } from "./src/screens/Home";
import { AiConsent, ParentalGate } from "./src/screens/Gate";
import { Library } from "./src/screens/Library";
import { Settings as SettingsScreen } from "./src/screens/Settings";
import { StoryScreen } from "./src/screens/Story";
import { Bedtime } from "./src/screens/Bedtime";
import { NightlyLimitReached } from "./src/screens/NightlyLimit";
import type { OfflineState } from "./src/screens/Library";
import { toggleFavourite, trimLibrary } from "./src/favourites";
import { cloudUnits } from "./src/offlineMatch";
import { deleteStoryAudio, offlineVoiceSupported, saveStoryAudio } from "./src/offlineVoice";
import { limitReached, recordStory } from "./src/usageCap";
import { installCrashReporting, setCrashContext } from "./src/crashReport";
import { CrashBoundary } from "./src/screens/CrashBoundary";

installCrashReporting();
import { defaultSettings, loadLibrary, loadSettings, newId, saveLibrary, saveSettings, type Settings } from "./src/storage";
import { normaliseTheme, personalise, sceneForTheme, storyThemes, type Language, type SavedStory } from "./src/story";
import { BEDTIME, DARK, LIGHT, MAX_WIDTH } from "./src/theme";

type Route = "home" | "writing" | "error" | "story" | "library" | "settings" | "bedtime";

const deviceLanguage = (): Language => (getLocales()[0]?.languageCode === "sv" ? "sv" : "en");

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [library, setLibrary] = useState<SavedStory[]>([]);
  const [route, setRoute] = useState<Route>("home");
  const [story, setStory] = useState<SavedStory | null>(null);
  const [error, setError] = useState<ApiErrorKind>("failed");
  const [reading, setReading] = useState(false);
  const [cloudVoice, setCloudVoice] = useState(false);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const libRef = useRef<SavedStory[]>([]);
  libRef.current = library;
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    Promise.all([loadSettings(deviceLanguage()), loadLibrary()]).then(([s, l]) => {
      setServerUrl(s.serverUrl);
      setSettings(s);
      setLibrary(l);
      void serverHasVoice().then(setCloudVoice);
    });
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...(prev ?? defaultSettings(deviceLanguage())), ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  const setLib = (next: SavedStory[]) => {
    // Remove saved voice files for stories that are gone.
    const keep = new Set(next.map((x) => x.id));
    for (const old of libRef.current) if (!keep.has(old.id) && old.offlineAudio) deleteStoryAudio(old.id);
    libRef.current = next;
    setLibrary(next);
    void saveLibrary(next);
    setStory((cur) => (cur ? (next.find((x) => x.id === cur.id) ?? cur) : cur));
  };

  const go = (r: Route) => {
    setRoute(r);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  // Crash reports read the latest settings; the child's name is scrubbed before sending.
  setCrashContext(() => ({ enabled: settings?.crashReports ?? false, names: [settings?.lastForm.childName ?? ""], route }));

  if (!settings) return <View style={{ flex: 1, backgroundColor: scheme === "dark" ? "#000" : "#F2F2F7" }} />;

  const p = settings.bedtime ? BEDTIME : scheme === "dark" ? DARK : LIGHT;
  const s = STRINGS[settings.language];
  const form = settings.lastForm;
  const scene =
    settings.background !== "auto" ? settings.background : sceneForTheme(route === "story" && story ? storyThemes(story) : form.themes);

  const overLimit = limitReached(settings.storyLog ?? [], settings.nightlyLimit ?? 0);

  const favourite = (id: string) => setLib(toggleFavourite(libRef.current, id));

  const offlineState = (st: SavedStory): OfflineState | undefined => {
    if (!offlineVoiceSupported || !st.tts) return undefined;
    if (saving.has(st.id)) return "saving";
    if (st.offlineAudio) return "saved";
    return cloudVoice ? "none" : undefined;
  };

  const saveOffline = async (st: SavedStory) => {
    if (saving.has(st.id)) return;
    setSaving((x) => new Set(x).add(st.id));
    try {
      const title = personalise(st.title, form.childName, st.language);
      const paras = st.paragraphs.map((x) => personalise(x, form.childName, st.language));
      const audio = await saveStoryAudio(st.id, cloudUnits(title, paras), st.language);
      setLib(libRef.current.map((x) => (x.id === st.id ? { ...x, offlineAudio: audio } : x)));
    } catch {
      // Leave the download button so the parent can try again.
    } finally {
      setSaving((x) => {
        const n = new Set(x);
        n.delete(st.id);
        return n;
      });
    }
  };

  const create = async () => {
    // One generation at a time, however fast Create is tapped (UAT F8).
    if (inFlight.current) return;
    if (limitReached(settings.storyLog ?? [], settings.nightlyLimit ?? 0)) return;
    inFlight.current = true;
    go("writing");
    try {
      const themes = form.themes.map(normaliseTheme);
      const res = await requestStory({
        age: form.age!,
        themes,
        length: form.length!,
        language: settings.language,
        namedHero: !!form.childName.trim(),
        lessons: form.lessons,
      });
      const saved: SavedStory = {
        id: newId(),
        createdAt: new Date().toISOString(),
        title: res.title,
        paragraphs: res.paragraphs,
        wordCount: res.wordCount,
        age: form.age!,
        themes,
        lessons: form.lessons,
        length: form.length!,
        language: settings.language,
        tts: form.tts,
      };
      setLib(trimLibrary([saved, ...libRef.current]));
      update({ storyLog: recordStory(settings.storyLog ?? []) });
      setStory(saved);
      go("story");
    } catch (e) {
      setError(e instanceof ApiError ? e.kind : "failed");
      go("error");
    } finally {
      inFlight.current = false;
    }
  };

  // First launch: parental gate, then AI disclosure and consent.
  const onboarding = !settings.gatePassed ? (
    <ParentalGate p={p} s={s} onPass={() => update({ gatePassed: true })} />
  ) : !settings.aiConsent ? (
    <AiConsent p={p} s={s} onAgree={() => update({ aiConsent: true })} />
  ) : null;

  let content: React.ReactNode;
  if (onboarding) content = onboarding;
  else if (route === "writing") content = <Writing p={p} s={s} />;
  else if (route === "error") content = <GenerationError p={p} s={s} kind={error} onRetry={create} onBack={() => go("home")} />;
  else if (route === "story" && story)
    content = (
      <StoryScreen
        p={p}
        s={s}
        story={story}
        childName={form.childName}
        bedtime={settings.bedtime}
        rate={settings.rate}
        cloudVoice={cloudVoice}
        textScale={settings.textScale}
        onTextScale={(textScale) => update({ textScale })}
        onBedtime={(bedtime) => update({ bedtime })}
        onNew={() => go("home")}
        onReadingChange={setReading}
        scrollRef={scrollRef}
        onFavourite={() => favourite(story.id)}
        onRoutine={() => setRoute("bedtime")}
        autoRoutine={settings.routineAfterStory ?? false}
        offlineState={offlineState(story)}
        onSaveOffline={() => void saveOffline(story)}
      />
    );
  else if (route === "library")
    content = (
      <Library
        p={p}
        s={s}
        stories={library}
        childName={form.childName}
        onOpen={(st) => {
          setStory(st);
          go("story");
        }}
        onDelete={(id) => setLib(library.filter((x) => x.id !== id))}
        onFavourite={favourite}
        offlineState={offlineState}
        onSaveOffline={(st) => void saveOffline(st)}
      />
    );
  else if (route === "settings")
    content = (
      <SettingsScreen
        p={p}
        s={s}
        language={settings.language}
        bedtime={settings.bedtime}
        rate={settings.rate}
        serverUrl={settings.serverUrl}
        background={settings.background}
        onBackground={(background) => update({ background })}
        storyCount={library.length}
        onLanguage={(language) => update({ language })}
        onBedtime={(bedtime) => update({ bedtime })}
        onRate={(rate) => update({ rate })}
        onServerUrl={(serverUrl) => {
          setServerUrl(serverUrl);
          update({ serverUrl });
          void serverHasVoice().then(setCloudVoice);
        }}
        onDeleteAll={() => setLib([])}
        nightlyLimit={settings.nightlyLimit ?? 0}
        onNightlyLimit={(nightlyLimit) => update({ nightlyLimit })}
        routineAfterStory={settings.routineAfterStory ?? false}
        onRoutineAfterStory={(routineAfterStory) => update({ routineAfterStory })}
        crashReports={settings.crashReports ?? true}
        onCrashReports={(crashReports) => update({ crashReports })}
      />
    );
  else content = <Home p={p} s={s} form={form} onChange={(lastForm) => update({ lastForm })} onCreate={create} onSettings={() => go("settings")} limitPanel={overLimit ? <NightlyLimitReached p={p} s={s} onLibrary={() => go("library")} /> : undefined} />;

  const tab = route === "library" ? "library" : route === "settings" ? "settings" : "home";
  const showTabs = !onboarding && route !== "writing";

  if (route === "bedtime" && !onboarding)
    return (
      <View style={{ flex: 1, backgroundColor: BEDTIME.sky[1] }}>
        <StatusBar style={BEDTIME.statusBar} hidden />
        <Background palette={BEDTIME} scene={scene} still />
        <Bedtime
          p={BEDTIME}
          s={s}
          childName={form.childName}
          language={settings.language}
          voice={!!story?.tts}
          rate={settings.rate}
          onDone={() => go(story ? "story" : "home")}
        />
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: p.sky[1] }}>
      <StatusBar style={p.statusBar} />
      <Background palette={p} scene={scene} still={reading || settings.bedtime} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 110, paddingHorizontal: 16 }}
        >
          <View style={{ width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center" }}>
            <CrashBoundary key={route} p={p} s={s} onReset={() => go("home")}>
              {content}
            </CrashBoundary>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {showTabs && (
        // Fade the page out behind the floating tab bar so text never shows around it.
        <Svg pointerEvents="none" width="100%" height={insets.bottom + 110} style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={p.fade} stopOpacity={0} />
              <Stop offset="0.55" stopColor={p.fade} stopOpacity={0.92} />
              <Stop offset="1" stopColor={p.fade} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
        </Svg>
      )}
      {showTabs && (
        <View
          accessibilityRole="tablist"
          style={{
            position: "absolute",
            bottom: insets.bottom + 12,
            alignSelf: "center",
            flexDirection: "row",
            gap: 4,
            padding: 6,
            borderRadius: 28,
            backgroundColor: p.tabBar,
            shadowColor: "#000",
            shadowOpacity: 0.15,
            shadowRadius: 20,
            shadowOffset: { width: 0, height: 6 },
            elevation: 6,
          }}
        >
          {(
            [
              ["home", "sparkles", s.create, () => go(story && route === "story" ? "home" : "home")],
              ["library", "book", s.library, () => go("library")],
              ["settings", "settings", s.settings, () => go("settings")],
            ] as const
          ).map(([key, icon, label, onPress]) => {
            const active = tab === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                onPress={onPress}
                style={{ minHeight: 48, minWidth: 64, paddingHorizontal: 14, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: active ? p.chip : "transparent" }}
              >
                <Ionicons name={(active ? icon : `${icon}-outline`) as keyof typeof Ionicons.glyphMap} size={22} color={active ? p.chipText : p.textMuted} />
                <Text style={{ fontFamily: FONT, fontSize: 11, fontWeight: "600", color: active ? p.chipText : p.textMuted, marginTop: 2 }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}
