// Settings (mock/settings.png): Ad Free, General, Privacy, Appearance, Video Player, Support, About.
import * as LocalAuthentication from "expo-local-authentication";
import { useRouter } from "expo-router";
import { Alert, ScrollView, View } from "react-native";

import { colors } from "@/src/theme";
import { APP_VERSION, LINKS } from "@/src/zuvia/config";
import { openExternal } from "@/src/zuvia/launch-service";
import { filterLabel } from "@/src/zuvia/content-filter-core.ts";
import { HOME_LABEL, LANGUAGE_LABEL } from "@/src/zuvia/settings-core.ts";
import { optionLabel } from "@/src/zuvia/sleep-timer-core.ts";
import { showAdPrivacyOptions, adsStatus } from "@/src/zuvia/ads-runtime";
import { useAdFreeStatus } from "@/src/zuvia/entitlement";
import { updateSettings, useSettings } from "@/src/zuvia/stores";
import { Row, ScreenHeader, Section, Toggle, screenStyles } from "@/src/zuvia/ui";

function unavailable(what: string) {
  Alert.alert(what, "Available after launch.");
}

export default function Settings() {
  const router = useRouter();
  const s = useSettings();
  const adFree = useAdFreeStatus();
  const { privacyOptions } = adsStatus.use();

  const setLock = async (on: boolean) => {
    if (on) {
      const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (!ok) {
        Alert.alert("Privacy Lock", "Set up Face ID, Touch ID or a passcode on this iPhone first.");
        return;
      }
    }
    updateSettings({ privacyLock: on });
  };
  const openLink = (url: string, label: string) => (url ? void openExternal(url) : unavailable(label));

  return (
    <View style={screenStyles.screen}>
      <ScreenHeader title="Settings" />
      <ScrollView contentContainerStyle={screenStyles.scroll}>
        {/* Ad Free status; prices live on My Account. */}
        <Section title="Ad Free">
          <Row icon="checkmark-circle" label="Ad Free" value={adFree} valueColor={adFree === "Active" ? colors.brand : undefined} onPress={() => router.push("/account")} />
          <Row icon="sparkles" label="Remove Ads" value="In-App Purchase" last onPress={() => router.push("/account")} />
        </Section>

        <Section title="General">
          <Row icon="home" label="Home Page" value={HOME_LABEL[s.homePage]} onPress={() => router.push("/setting/home-page")} />
          <Row icon="globe" label="Language" value={LANGUAGE_LABEL[s.language]} last onPress={() => router.push("/setting/language")} />
        </Section>

        <Section title="Privacy">
          <Row icon="time" label="Browsing History" onPress={() => router.push("/setting/browsing-history")} />
          <Row icon="lock-closed" label="Privacy Lock" chevron={false} right={<Toggle label="Privacy Lock" value={s.privacyLock} onChange={setLock} />} />
          <Row icon="funnel" label="Content Filters" value={filterLabel(s.contentFilter)} last={!privacyOptions} onPress={() => router.push("/setting/content-filters")} />
          {privacyOptions ? <Row icon="megaphone" label="Ad Privacy" last onPress={() => void showAdPrivacyOptions()} /> : null}
        </Section>

        <Section title="Appearance">
          <Row icon="moon" label="Dark Theme" chevron={false} right={<Toggle label="Dark Theme" value onChange={() => Alert.alert("Dark Theme", "Zuvia is dark only for now.")} />} />
          <Row icon="apps" label="App Icons" value="Default" last onPress={() => router.push("/setting/app-icons")} />
        </Section>

        <Section title="Video Player">
          <Row icon="options" label="Player Settings" onPress={() => router.push("/setting/player")} />
          <Row icon="stopwatch" label="Sleep Timer" value={optionLabel(s.sleepTimerMin)} last onPress={() => router.push("/setting/sleep-timer")} />
        </Section>

        <Section title="Support">
          <Row icon="star" label="Rate Zuvia" onPress={() => openLink(LINKS.rateUrl, "Rate Zuvia")} />
          <Row icon="book" label="Tutorials" onPress={() => router.push("/info/tutorials")} />
          <Row icon="help-circle" label="FAQ" onPress={() => router.push("/info/faq")} />
          <Row icon="mail" label="Contact" last onPress={() => openLink(LINKS.contactEmail ? `mailto:${LINKS.contactEmail}` : "", "Contact")} />
        </Section>

        <Section title="About">
          <Row icon="document-text" label="Release Notes" onPress={() => router.push("/info/release-notes")} />
          <Row icon="information-circle" label="Version" value={APP_VERSION} chevron={false} />
          <Row icon="document" label="Terms of Use" onPress={() => openLink(LINKS.terms, "Terms of Use")} />
          <Row icon="shield-checkmark" label="Privacy Policy" last onPress={() => openLink(LINKS.privacy, "Privacy Policy")} />
        </Section>
      </ScrollView>
    </View>
  );
}
