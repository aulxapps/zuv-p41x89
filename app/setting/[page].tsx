// Settings sub-pages: home-page, language, browsing-history, content-filters, app-icons, player, sleep-timer.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import Ionicons from "@react-native-vector-icons/ionicons";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { colors } from "@/src/theme";
import { youtubeBackgroundNow } from "@/src/background";
import { youtubeAdblockEnabled } from "@/src/youtube-adblock-core";
import { FILTER_LEVELS, filterLabel } from "@/src/zuvia/content-filter-core.ts";
import { HOME_LABEL, LANGUAGE_LABEL, type HomePage, type Language } from "@/src/zuvia/settings-core.ts";
import { SLEEP_OPTIONS_MIN, optionLabel } from "@/src/zuvia/sleep-timer-core.ts";
import { cancelSleepTimer, startSleepTimer, useSleepCountdown } from "@/src/zuvia/sleep-timer";
import { updateSettings, useSettings, wipeHistory } from "@/src/zuvia/stores";
import { Row, ScreenHeader, Section, Toggle, screenStyles } from "@/src/zuvia/ui";

const TITLES: Record<string, string> = {
  "home-page": "Home Page",
  language: "Language",
  "browsing-history": "Browsing History",
  "content-filters": "Content Filters",
  "app-icons": "App Icons",
  player: "Player Settings",
  "sleep-timer": "Sleep Timer",
};

function Check({ on }: { on: boolean }) {
  return on ? <Ionicons name="checkmark" size={20} color={colors.brand} /> : null;
}

export default function SettingPage() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const router = useRouter();
  const s = useSettings();
  const countdown = useSleepCountdown();
  const [custom, setCustom] = useState(s.customHomeUrl);

  let body: React.ReactNode = null;
  switch (page) {
    case "home-page":
      body = (
        <>
          <Section footer="Google and Custom open when Zuvia starts. Start Page is the page with the tiles.">
            {(["start", "google", "custom"] as HomePage[]).map((h, i) => (
              <Row key={h} label={HOME_LABEL[h]} chevron={false} last={i === 2} right={<Check on={s.homePage === h} />} onPress={() => (h === "custom" && !s.customHomeUrl ? updateSettings({ homePage: "custom" }) : updateSettings({ homePage: h }))} />
            ))}
          </Section>
          {s.homePage === "custom" || custom ? (
            <Section title="Custom address">
              <View style={{ padding: 12 }}>
                <TextInput
                  testID="custom-home-input"
                  value={custom}
                  onChangeText={setCustom}
                  onEndEditing={() => {
                    const t = custom.trim();
                    updateSettings({ customHomeUrl: t, homePage: "custom" });
                    if (!/^https?:\/\/[^\s/]+/i.test(t)) Alert.alert("Home Page", "Enter a full address starting with https://");
                  }}
                  placeholder="https://example.com"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={{ color: "#fff", fontSize: 16 }}
                />
              </View>
            </Section>
          ) : null}
        </>
      );
      break;
    case "language":
      body = (
        <Section footer="Zuvia is in English for now. Your choice is saved for when translations are added.">
          {(Object.keys(LANGUAGE_LABEL) as Language[]).map((l, i, a) => (
            <Row key={l} label={LANGUAGE_LABEL[l]} chevron={false} last={i === a.length - 1} right={<Check on={s.language === l} />} onPress={() => updateSettings({ language: l })} />
          ))}
        </Section>
      );
      break;
    case "browsing-history":
      body = (
        <>
          <Section footer="When this is off, Zuvia does not record the pages you visit. YouTube keeps its own watch history inside YouTube.">
            <Row label="Keep Browsing History" chevron={false} last right={<Toggle label="Keep Browsing History" value={s.keepHistory} onChange={(v) => updateSettings({ keepHistory: v })} />} />
          </Section>
          <Section>
            <Row
              label="Clear History"
              destructive
              chevron={false}
              last
              onPress={() =>
                Alert.alert("Clear history?", undefined, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Clear", style: "destructive", onPress: wipeHistory },
                ])
              }
            />
          </Section>
        </>
      );
      break;
    case "content-filters":
      body = (
        <Section footer="Adult blocks a built-in list of adult websites in Zuvia's browser. It does not filter YouTube; use YouTube's own Restricted Mode for that.">
          {FILTER_LEVELS.map((f, i) => (
            <Row key={f} label={filterLabel(f)} chevron={false} last={i === FILTER_LEVELS.length - 1} right={<Check on={s.contentFilter === f} />} onPress={() => updateSettings({ contentFilter: f })} />
          ))}
        </Section>
      );
      break;
    case "app-icons":
      body = (
        <Section footer="More icons are coming.">
          <Row label="Default" chevron={false} last right={<Check on />} />
        </Section>
      );
      break;
    case "player": {
      const bg = youtubeBackgroundNow();
      const ads = youtubeAdblockEnabled(process.env.EXPO_PUBLIC_YOUTUBE_ADBLOCK);
      body = (
        <Section footer="YouTube plays in Zuvia's own YouTube page. These switches are set when the app is built.">
          <Row label="Background & lock-screen play" value={bg ? "On" : "Off"} chevron={false} />
          <Row label="Ad blocking" value={ads ? "On" : "Off"} chevron={false} last />
        </Section>
      );
      break;
    }
    case "sleep-timer":
      body = (
        <>
          {countdown ? (
            <Section title="Running" footer="When it reaches zero, Zuvia pauses YouTube and the page you are on.">
              <Row label="Time left" value={countdown} chevron={false} />
              <Row label="Cancel Timer" destructive chevron={false} last onPress={cancelSleepTimer} />
            </Section>
          ) : null}
          <Section title="Start a timer" footer="Tapping a length starts the timer now and remembers it.">
            {SLEEP_OPTIONS_MIN.map((m, i) => (
              <Row
                key={m}
                label={optionLabel(m)}
                chevron={false}
                last={i === SLEEP_OPTIONS_MIN.length - 1}
                right={<Check on={s.sleepTimerMin === m} />}
                onPress={() => {
                  updateSettings({ sleepTimerMin: m });
                  if (m === 0) cancelSleepTimer();
                  else startSleepTimer(m);
                }}
              />
            ))}
          </Section>
        </>
      );
      break;
    default:
      body = (
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.muted, textAlign: "center", marginTop: 80 }}>This page does not exist.</Text>
        </Pressable>
      );
  }

  return (
    <View style={screenStyles.screen}>
      <ScreenHeader title={TITLES[page ?? ""] ?? "Settings"} />
      <ScrollView contentContainerStyle={screenStyles.scroll}>{body}</ScrollView>
    </View>
  );
}
