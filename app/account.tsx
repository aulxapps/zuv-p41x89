// My Account: matches Deep's reference screenshot. StoreKit through react-native-iap.
// PLACEHOLDER product IDs (see products-core): nothing exists in App Store Connect, so until Deep creates the
// products a tap explains that purchases are not available yet. Prices fall back to the placeholders in products-core.
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";

import { colors } from "@/src/theme";
import { useAdFreeStatus, useEntitlement } from "@/src/zuvia/entitlement";
import { buy, purchaseBusy, restore, storeProducts } from "@/src/zuvia/iap-service";
import { ACCOUNT_COPY, PRODUCTS, priceLabel } from "@/src/zuvia/products-core.ts";
import { Row, ScreenHeader, Section, screenStyles } from "@/src/zuvia/ui";

const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function Account() {
  const status = useAdFreeStatus();
  const ent = useEntitlement();
  const busy = purchaseBusy.use();
  const store = storeProducts.use();

  const onBuy = async (id: string, title: string) => {
    const r = await buy(id);
    if (r === "unavailable") Alert.alert(title, "Purchases are not available yet.");
    else if (r === "error") Alert.alert(title, "The purchase could not be completed. You have not been charged.");
  };
  const onRestore = async () => {
    const r = await restore();
    if (r === "restored") Alert.alert("Restored", "Ad Free is active again.");
    else if (r === "nothing") Alert.alert("Nothing to restore", "No active Ad Free purchase was found for this Apple ID.");
    else if (r === "unavailable") Alert.alert("Restore Previous Purchases", "Purchases are not available yet.");
    else Alert.alert("Could not restore", "Please try again in a moment.");
  };
  const spinner = (id: string) => (busy === id ? <ActivityIndicator color={colors.brand} style={{ marginRight: 6 }} /> : undefined);

  return (
    <View style={screenStyles.screen}>
      <ScreenHeader title="My Account" />
      <ScrollView contentContainerStyle={screenStyles.scroll}>
        {/* No section header: the reference starts with the Ad Free status row. */}
        <Section footer={ACCOUNT_COPY.adFreeNote}>
          <Row testID="account-status" label="Ad Free" value={status} valueColor={status === "Active" ? colors.brand : colors.muted} chevron={false} last={!(status === "Active" && ent.expiresAt)} />
          {status === "Active" && ent.expiresAt ? <Row label="Renews / ends" value={fmt(ent.expiresAt)} chevron={false} last /> : null}
        </Section>

        {/* One grouped card: both Remove Ads prices (grey, as in the reference) and Restore Previous Purchases. */}
        <Section footer={ACCOUNT_COPY.restoreNote}>
          {PRODUCTS.map((p) => (
            <Row
              key={p.id}
              testID={`buy-${p.id}`}
              label={p.title}
              value={priceLabel(p.id, store)}
              right={spinner(p.id)}
              last={false}
              onPress={busy ? undefined : () => onBuy(p.id, p.title)}
            />
          ))}
          <Row testID="account-restore" label="Restore Previous Purchases" right={spinner("restore")} last onPress={busy ? undefined : onRestore} />
        </Section>

        <Section footer={ACCOUNT_COPY.familyNote}>
          <Row testID="account-family" label="Family Sharing" value="On" valueColor={colors.brand} chevron={false} last />
        </Section>
      </ScrollView>
    </View>
  );
}
