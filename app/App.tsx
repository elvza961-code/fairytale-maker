import { Ionicons } from "@expo/vector-icons";
import { getLocales } from "expo-localization";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useColorScheme, View, type ScrollViewInstance } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, requestImage, requestStory, serverFeatures, setServerUrl, type ApiErrorKind, type PreviousPart } from "./src/api";
import { Background } from "./src/components/Background";
import { FONT } from "./src/components/ui";
import { STRINGS } from "./src/i18n";
import { GenerationError, Home, Writing } from "./src/screens/Home";
import { AiConsent, ParentalGate } from "./src/screens/Gate";
import { Library } from "./src/screens/Library";
import { Settings as SettingsScreen } from "./src/screens/Settings";
import { StoryScreen } from "./src/screens/Story";
import { defaultSettings, loadLibrary, loadSettings, newId, saveLibrary, saveSettings, type Settings } from "./src/storage";
import { heroNames, normaliseTheme, sceneForTheme, storyThemes, type Language, type SavedStory } from "./src/story";
import { BEDTIME, DARK, LIGHT, MAX_WIDTH, sceneColors } from "./src/theme";

type Route = "home" | "writing" | "error" | "story" | "library" | "settings";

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
  const [pictures, setPictures] = useState(false);
  const [painting, setPainting] = useState<string | null>(null);
  const lastAfter = useRef<SavedStory | undefined>(undefined);
  const checkServer = () =>
    void serverFeatures().then((f) => {
      setCloudVoice(f.tts);
      setPictures(f.images);
    });
  const inFlight = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    Promise.all([loadSettings(deviceLanguage()), loadLibrary()]).then(([s, l]) => {
      setServerUrl(s.serverUrl);
      setSettings(s);
      setLibrary(l);
      checkServer();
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
    setLibrary(next);
    void saveLibrary(next);
  };

  const go = (r: Route) => {
    setRoute(r);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  if (!settings) return <View style={{ flex: 1, backgroundColor: scheme === "dark" ? "#000" : "#F2F2F7" }} />;

  const p = settings.bedtime ? BEDTIME : scheme === "dark" ? DARK : LIGHT;
  const s = STRINGS[settings.language];
  const form = settings.lastForm;
  const scene =
    settings.background !== "auto" ? settings.background : sceneForTheme(route === "story" && story ? storyThemes(story) : form.themes);

  // Page colour and the fade behind the tab bar follow the scene so the bottom edge blends in.
  const sceneSet = sceneColors(scene, p.mode !== "light");
  const fade = p.mode === "bedtime" ? p.fade : sceneSet.near;

  /** Paints the story picture in the background; the story is readable straight away. */
  const paint = async (st: SavedStory) => {
    setPainting(st.id);
    const url = await requestImage({ title: st.title, summary: st.summary, themes: st.themes, language: st.language });
    setPainting((cur) => (cur === st.id ? null : cur));
    if (!url) return;
    const withPic = { ...st, imageUrl: url };
    setStory((cur) => (cur?.id === st.id ? withPic : cur));
    setLibrary((cur) => {
      const next = cur.map((x) => (x.id === st.id ? withPic : x));
      void saveLibrary(next);
      return next;
    });
  };

  /** Create a new story, or (with `after`) the next part of an existing one. */
  const create = async (after?: SavedStory) => {
    lastAfter.current = after;
    // One generation at a time, however fast Create is tapped (UAT F8).
    if (inFlight.current) return;
    inFlight.current = true;
    go("writing");
    try {
      const themes = form.themes.map(normaliseTheme);
      // Only how many heroes there are is sent, never who they are.
      const heroes = after ? (after.heroes ?? heroNames(form.childNames)) : heroNames(form.childNames);
      const heroCount = heroes.length;
      // The part before travels as its name-free title and summary only.
      const previous: PreviousPart | undefined = after
        ? { title: after.title, summary: after.summary || after.paragraphs.slice(-2).join(" ").slice(0, 1500), chapter: after.chapter ?? 1 }
        : undefined;
      const res = await requestStory({
        age: after?.age ?? form.age!,
        themes: after ? after.themes : themes,
        length: after?.length ?? form.length!,
        language: after?.language ?? settings.language,
        heroCount,
        lessons: after ? (after.lessons ?? []) : form.lessons,
        ...(previous ? { previous } : {}),
      });
      const saved: SavedStory = {
        id: newId(),
        createdAt: new Date().toISOString(),
        title: res.title,
        paragraphs: res.paragraphs,
        heroes,
        wordCount: res.wordCount,
        summary: res.summary,
        age: after?.age ?? form.age!,
        themes: after ? after.themes : themes,
        lessons: after ? after.lessons : form.lessons,
        length: after?.length ?? form.length!,
        language: after?.language ?? settings.language,
        tts: after?.tts ?? form.tts,
        seriesId: after ? (after.seriesId ?? after.id) : undefined,
        chapter: after ? (after.chapter ?? 1) + 1 : undefined,
      };
      setLib([saved, ...library].slice(0, 200));
      setStory(saved);
      go("story");
      if (pictures) void paint(saved);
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
  else if (route === "error") content = <GenerationError p={p} s={s} kind={error} onRetry={() => void create(lastAfter.current)} onBack={() => go("home")} />;
  else if (route === "story" && story)
    content = (
      <StoryScreen
        p={p}
        s={s}
        story={story}
        childNames={story.heroes ?? form.childNames}
        bedtime={settings.bedtime}
        rate={settings.rate}
        cloudVoice={cloudVoice && settings.voice === "cloud"}
        textScale={settings.textScale}
        onTextScale={(textScale) => update({ textScale })}
        onBedtime={(bedtime) => update({ bedtime })}
        onNew={() => go("home")}
        onContinue={() => void create(story)}
        painting={painting === story.id}
        onReadingChange={setReading}
        scrollRef={scrollRef}
      />
    );
  else if (route === "library")
    content = (
      <Library
        p={p}
        s={s}
        stories={library}
        childNames={form.childNames}
        onOpen={(st) => {
          setStory(st);
          go("story");
        }}
        onDelete={(id) => setLib(library.filter((x) => x.id !== id))}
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
        voice={settings.voice}
        onVoice={(voice) => update({ voice })}
        onBackground={(background) => update({ background })}
        storyCount={library.length}
        onLanguage={(language) => update({ language })}
        onBedtime={(bedtime) => update({ bedtime })}
        onRate={(rate) => update({ rate })}
        onServerUrl={(serverUrl) => {
          setServerUrl(serverUrl);
          update({ serverUrl });
          checkServer();
        }}
        onDeleteAll={() => setLib([])}
      />
    );
  else content = <Home p={p} s={s} form={form} onChange={(lastForm) => update({ lastForm })} onCreate={() => void create()} onSettings={() => go("settings")} />;

  const tab = route === "library" ? "library" : route === "settings" ? "settings" : "home";
  const showTabs = !onboarding && route !== "writing";

  return (
    <View style={{ flex: 1, backgroundColor: p.mode === "bedtime" ? p.sky[1] : sceneSet.sky[1] }}>
      <StatusBar style={p.statusBar} />
      <Background palette={p} scene={scene} still={reading || settings.bedtime} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 110, paddingHorizontal: 16 }}
        >
          <View style={{ width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center" }}>{content}</View>
        </ScrollView>
      </KeyboardAvoidingView>
      {showTabs && (
        // Fade the page out behind the floating tab bar so text never shows around it.
        <Svg pointerEvents="none" width="100%" height={insets.bottom + 110} style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={fade} stopOpacity={0} />
              <Stop offset="0.55" stopColor={fade} stopOpacity={0.92} />
              <Stop offset="1" stopColor={fade} stopOpacity={1} />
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
