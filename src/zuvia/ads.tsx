// Banner and native ad views (TEST units). Each renders nothing unless ads-core.canShowAd allows it:
// free user, consent given, saved status read, right screen, and the YouTube page is not drawn over the app.
import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import type { NativeAd } from "react-native-google-mobile-ads";

import { colors } from "@/src/theme";
import { useYoutubeSite } from "@/src/youtube-site-store";
import { canShowAd, type AdPlacement, type Surface } from "./ads-core.ts";
import { UNIT, adsStatus, loadGma } from "./ads-runtime";
import { useAdFree, useHydrated } from "./entitlement";

function useCanShow(placement: AdPlacement, surface: Surface): boolean {
  const adFree = useAdFree();
  const hydrated = useHydrated();
  const { canRequestAds } = adsStatus.use();
  const yt = useYoutubeSite();
  return canShowAd(placement, { adFree, hydrated, canRequestAds, surface, youtubeVisible: yt.visible, locked: false });
}

export function AdBanner({ placement, surface }: { placement: AdPlacement; surface: Surface }) {
  const show = useCanShow(placement, surface);
  const m = loadGma();
  const [failed, setFailed] = useState(false);
  if (!show || !m || failed) return null;
  const { BannerAd, BannerAdSize } = m;
  return (
    <View style={styles.banner} testID={`ad-${placement}`}>
      <BannerAd unitId={UNIT.adaptiveBanner} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} requestOptions={{ requestNonPersonalizedAdsOnly: adsStatus.get().att !== "granted" }} onAdFailedToLoad={() => setFailed(true)} />
    </View>
  );
}

/** A native ad styled like a Zuvia card: icon, headline, body, call to action, and a clear "Ad" label. */
export function AdNative({ placement, surface }: { placement: AdPlacement; surface: Surface }) {
  const show = useCanShow(placement, surface);
  const m = loadGma();
  const [ad, setAd] = useState<NativeAd | null>(null);

  useEffect(() => {
    if (!show || !m) return;
    let alive = true;
    let loaded: NativeAd | null = null;
    m.NativeAd.createForAdRequest(UNIT.native, { requestNonPersonalizedAdsOnly: adsStatus.get().att !== "granted" })
      .then((n) => {
        if (!alive) return n.destroy();
        loaded = n;
        setAd(n);
      })
      .catch(() => {});
    return () => {
      alive = false;
      loaded?.destroy();
    };
  }, [show, m]);

  if (!show || !m || !ad) return null;
  const { NativeAdView, NativeAsset, NativeAssetType } = m;
  return (
    <NativeAdView nativeAd={ad} style={styles.native} testID={`ad-${placement}`}>
      <View style={styles.nativeRow}>
        {ad.icon ? (
          <NativeAsset assetType={NativeAssetType.ICON}>
            <Image source={{ uri: ad.icon.url }} style={styles.iconBox} />
          </NativeAsset>
        ) : null}
        <View style={{ flex: 1 }}>
          <View style={styles.adTagRow}>
            <Text style={styles.adTag}>Ad</Text>
            <NativeAsset assetType={NativeAssetType.HEADLINE}>
              <Text style={styles.headline} numberOfLines={1}>
                {ad.headline}
              </Text>
            </NativeAsset>
          </View>
          <NativeAsset assetType={NativeAssetType.BODY}>
            <Text style={styles.body} numberOfLines={2}>
              {ad.body}
            </Text>
          </NativeAsset>
        </View>
        <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
          <Text style={styles.cta}>{ad.callToAction}</Text>
        </NativeAsset>
      </View>
    </NativeAdView>
  );
}

const styles = StyleSheet.create({
  banner: { alignItems: "center", backgroundColor: colors.surface },
  native: { alignSelf: "stretch", backgroundColor: "#141416", borderRadius: 16, padding: 12 },
  nativeRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconBox: { width: 44, height: 44, borderRadius: 10, backgroundColor: "#2A2A2E" },
  adTagRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  adTag: { color: colors.onBrand, backgroundColor: colors.brand, fontSize: 10, fontWeight: "800", paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: "hidden" },
  headline: { flex: 1, color: "#fff", fontSize: 15, fontWeight: "600" },
  body: { color: colors.muted, fontSize: 12, marginTop: 2 },
  cta: { color: colors.onBrand, backgroundColor: colors.brand, fontSize: 13, fontWeight: "700", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, overflow: "hidden" },
});
