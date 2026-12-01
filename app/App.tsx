import { Ionicons } from "@expo/vector-icons";
import { getLocales } from "expo-localization";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useColorScheme, View, type ScrollViewInstance } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError, requestImage, requestStory, serverFeatures, setServerUrl, type PreviousPart } from "./src/api";
import { Background } from "./src/components/Background";
import { FONT } from "./src/components/ui";
import { STRINGS } from "./src/i18n";
import { GenerationError, Home, Writing, type ErrorKind } from "./src/screens/Home";
import { KeyError, requestStoryDirect } from "./src/directAi";
import { getKey } from "./src/keys";
import { AiConsent, ParentalGate } from "./src/screens/Gate";
import { Library } from "./src/screens/Library";
import { Settings as SettingsScreen } from "./src/screens/Settings";
import { StoryScreen } from "./src/screens/Story";
import { Bedtime } from "./src/screens/Bedtime";
import { NightlyLimitReached } from "./src/screens/NightlyLimit";
import type { OfflineState } from "./src/screens/Library";
import { toggleFavourite, trimLibrary } from "./src/favourites";
import { buildReadingUnits, cloudTexts } from "./src/readingUnits";
import { deleteStoryAudio, offlineVoiceSupported, saveStoryAudio } from "./src/offlineVoice";
import { limitReached, recordStory } from "./src/usageCap";
import { installCrashReporting, setCrashContext } from "./src/crashReport";
import { CrashBoundary } from "./src/screens/CrashBoundary";

installCrashReporting();
import { defaultSettings, loadLibrary, loadSettings, newId, saveLibrary, saveSettings, withLanguage, type Settings } from "./src/storage";
import { heroNames, normaliseTheme, sceneForTheme, storyThemes, type Language, type SavedStory } from "./src/story";
import { BEDTIME, DARK, LIGHT, MAX_WIDTH, sceneColors } from "./src/theme";
import { useAppFade } from "./src/appFade";
import { deviceVoiceLanguage } from "./src/deviceVoice";
import { LANGUAGES } from "./src/story";

// Keep the splash up until settings and the library are loaded, then fade the app in.
void SplashScreen.preventAutoHideAsync().catch(() => {});
try {
  SplashScreen.setOptions({ duration: 300, fade: true });
} catch {
  // older native module
}

type Route = "home" | "writing" | "error" | "story" | "library" | "settings" | "bedtime";

const deviceLanguage = (): Language => {
  const code = getLocales()[0]?.languageCode;
  // Croatian and Serbian phones get Bosnian, the closest of our languages.
  return code === "sv" ? "sv" : code === "bs" || code === "hr" || code === "sr" ? "bs" : "en";
};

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
  const [error, setError] = useState<ErrorKind>("failed");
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
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const libRef = useRef<SavedStory[]>([]);
  libRef.current = library;
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    Promise.all([loadSettings(deviceLanguage()), loadLibrary()]).then(([s, l]) => {
      setServerUrl(s.serverUrl);
      setSettings(s);
      setLibrary(l);
      checkServer();
      void SplashScreen.hideAsync().catch(() => {});
      // Find the best installed device voice per language (Bosnian falls back to Croatian/Serbian).
      for (const lang of LANGUAGES) void deviceVoiceLanguage(lang);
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
  setCrashContext(() => ({ enabled: !!settings?.aiConsent && (settings?.crashReports ?? false), names: settings?.lastForm.childNames ?? [], route }));

  const fadeAnim = useAppFade(!!settings, !!settings?.bedtime, () => {
    if (route === "home" || route === "writing") return "exit";
    go(route === "bedtime" && story ? "story" : "home");
    return "handled";
  });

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
    // Offered only when the parent chose the soothing voice and the server has it.
    return settings.voice === "cloud" && cloudVoice ? "none" : undefined;
  };

  const saveOffline = async (st: SavedStory) => {
    if (saving.has(st.id)) return;
    setSaving((x) => new Set(x).add(st.id));
    try {
      // Only the name-free cloud texts are sent to /api/tts and saved; names stay on the device voice.
      const texts = cloudTexts(buildReadingUnits(st, st.heroes ?? form.childNames, true));
      const audio = await saveStoryAudio(st.id, texts, st.language);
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
    if (limitReached(settings.storyLog ?? [], settings.nightlyLimit ?? 0)) return;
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
      const body = {
        age: after?.age ?? form.age!,
        themes: after ? after.themes : themes,
        length: after?.length ?? form.length!,
        language: after?.language ?? settings.language,
        heroCount,
        lessons: after ? (after.lessons ?? []) : form.lessons,
        ...(previous ? { previous } : {}),
      };
      // A grown-up's own AI key: the phone asks that AI company directly (same body, no names).
      const own = settings.ownAi;
      const key = own ? await getKey(own.provider) : null;
      const res = own && key ? await requestStoryDirect(own.provider, key, body, own.model || undefined) : await requestStory(body);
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
      setLib(trimLibrary([saved, ...libRef.current]));
      update({ storyLog: recordStory(settings.storyLog ?? []) });
      setStory(saved);
      go("story");
      if (pictures) void paint(saved);
    } catch (e) {
      setError(e instanceof KeyError ? (e.problem === "offline" ? "offline" : `key_${e.problem}`) : e instanceof ApiError ? e.kind : "failed");
      go("error");
    } finally {
      inFlight.current = false;
    }
  };

  // First launch: parental gate, then AI disclosure and consent.
  const onboarding = !settings.gatePassed ? (
    <ParentalGate p={p} s={s} onPass={() => update({ gatePassed: true })} />
  ) : !settings.aiConsent ? (
    <AiConsent p={p} s={s} onAgree={() => update({ aiConsent: true })} crashReports={settings.crashReports ?? true} onCrashReports={(crashReports) => update({ crashReports })} />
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
        preferCloud={settings.voice === "cloud"}
        textScale={settings.textScale}
        onTextScale={(textScale) => update({ textScale })}
        onBedtime={(bedtime) => update({ bedtime })}
        onNew={() => go("home")}
        onContinue={() => void create(story)}
        painting={painting === story.id}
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
        childNames={form.childNames}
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
        voice={settings.voice}
        onVoice={(voice) => update({ voice })}
        onBackground={(background) => update({ background })}
        storyCount={library.length}
        onLanguage={(language) => setSettings((prev) => {
          // Theme picks follow the new language; typed-in themes are cleared (UAT P3).
          if (!prev) return prev;
          const next = withLanguage(prev, language);
          void saveSettings(next);
          return next;
        })}
        onBedtime={(bedtime) => update({ bedtime })}
        onRate={(rate) => update({ rate })}
        onServerUrl={(serverUrl) => {
          setServerUrl(serverUrl);
          update({ serverUrl });
          checkServer();
        }}
        onDeleteAll={() => setLib([])}
        nightlyLimit={settings.nightlyLimit ?? 0}
        onNightlyLimit={(nightlyLimit) => update({ nightlyLimit })}
        routineAfterStory={settings.routineAfterStory ?? false}
        onRoutineAfterStory={(routineAfterStory) => update({ routineAfterStory })}
        crashReports={settings.crashReports ?? true}
        onCrashReports={(crashReports) => update({ crashReports })}
        ownAi={settings.ownAi ?? null}
        onOwnAi={(ownAi) => update({ ownAi })}
      />
    );
  else content = <Home p={p} s={s} form={form} onChange={(lastForm) => update({ lastForm })} onCreate={() => void create()} onSettings={() => go("settings")} limitPanel={overLimit ? <NightlyLimitReached p={p} s={s} onLibrary={() => go("library")} /> : undefined} />;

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
          childName={(story?.heroes ?? heroNames(form.childNames)).join(" & ")}
          language={settings.language}
          voice={!!story?.tts}
          rate={settings.rate}
          onDone={() => go(story ? "story" : "home")}
        />
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: p.mode === "bedtime" ? p.sky[1] : sceneSet.sky[1] }}>
      <StatusBar style={p.statusBar} />
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, fadeAnim.sceneStyle]}>
        <Background palette={p} scene={scene} still={reading || settings.bedtime} />
      </Animated.View>
      <Animated.View style={[{ flex: 1 }, fadeAnim.contentStyle]}>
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
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ fontFamily: FONT, fontSize: 11, fontWeight: "600", color: active ? p.chipText : p.textMuted, marginTop: 2 }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      </Animated.View>
      {/* Lights out: fades to black when back closes the app. */}
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000" }, fadeAnim.overlayStyle]} />
    </View>
  );
}
