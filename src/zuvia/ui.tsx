// Shared Zuvia UI pieces: screen header, grouped rows (iOS Settings style), toggle, empty state, round buttons.
import Ionicons from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/src/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function ScreenHeader({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")));
  return (
    <View style={[s.header, { paddingTop: insets.top + 8 }]}>
      <Pressable testID="header-back" accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={back} style={s.headerSide}>
        <Ionicons name="chevron-back" size={24} color={colors.brand} />
      </Pressable>
      <Text style={s.headerTitle} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      <View style={[s.headerSide, { alignItems: "flex-end" }]}>{right}</View>
    </View>
  );
}

export function Section({ title, children, footer }: { title?: string; children: ReactNode; footer?: string }) {
  return (
    <View style={s.section}>
      {title ? <Text style={s.sectionTitle}>{title.toUpperCase()}</Text> : null}
      <View style={s.group}>{children}</View>
      {footer ? <Text style={s.footer}>{footer}</Text> : null}
    </View>
  );
}

export function Row({
  icon,
  label,
  value,
  onPress,
  chevron = true,
  right,
  last,
  destructive,
  testID,
  valueColor,
}: {
  icon?: IconName;
  label: string;
  value?: string;
  onPress?: () => void;
  chevron?: boolean;
  right?: ReactNode;
  last?: boolean;
  destructive?: boolean;
  testID?: string;
  valueColor?: string;
}) {
  const body = (
    <View style={[s.row, !last && s.rowDivider]}>
      {icon ? <Ionicons name={icon} size={16} color={destructive ? colors.error : colors.brand} style={s.rowIcon} /> : null}
      <Text style={[s.rowLabel, destructive && { color: colors.error }]} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={[s.rowValue, valueColor ? { color: valueColor, fontWeight: "600" } : null]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {onPress && chevron ? <Ionicons name="chevron-forward" size={16} color={colors.muted} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.6 }}>
      {body}
    </Pressable>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onChange}
      trackColor={{ false: "#3A3A3C", true: colors.brand }}
      thumbColor="#FFFFFF"
      ios_backgroundColor="#3A3A3C"
    />
  );
}

export function EmptyState({ icon, title, hint }: { icon: IconName; title: string; hint?: string }) {
  return (
    <View style={s.empty}>
      <Ionicons name={icon} size={40} color={colors.muted} />
      <Text style={s.emptyTitle}>{title}</Text>
      {hint ? <Text style={s.emptyHint}>{hint}</Text> : null}
    </View>
  );
}

export function RoundButton({ icon, onPress, label, disabled, testID, primary }: { icon: IconName; onPress: () => void; label: string; disabled?: boolean; testID?: string; primary?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.round, primary && { backgroundColor: colors.brand }, disabled && { opacity: 0.35 }, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={icon} size={20} color={primary ? colors.onBrand : "#fff"} />
    </Pressable>
  );
}

export const screenStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  scroll: { paddingHorizontal: 16, paddingBottom: 48 },
});

const CARD = "#1C1C1E";
const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingBottom: 10, backgroundColor: colors.surface },
  headerSide: { width: 72, justifyContent: "center" },
  headerTitle: { flex: 1, textAlign: "center", color: "#fff", fontSize: 20, fontWeight: "700" },
  section: { marginTop: 18 },
  sectionTitle: { color: colors.muted, fontSize: 12, fontWeight: "600", marginLeft: 12, marginBottom: 6, letterSpacing: 0.4 },
  group: { backgroundColor: CARD, borderRadius: 14, overflow: "hidden" },
  footer: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 8, marginHorizontal: 12 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, minHeight: 46 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.12)" },
  rowIcon: { width: 24, marginRight: 8 },
  rowLabel: { flex: 1, color: "#fff", fontSize: 16 },
  rowValue: { color: colors.muted, fontSize: 14, marginRight: 6, maxWidth: "50%" },
  empty: { alignItems: "center", justifyContent: "center", paddingTop: 96, paddingHorizontal: 32, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  emptyHint: { color: colors.muted, fontSize: 14, textAlign: "center" },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#1C1C1E", alignItems: "center", justifyContent: "center" },
});
