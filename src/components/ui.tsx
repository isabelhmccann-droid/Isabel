import React, { useContext, createContext, useState, ReactNode } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  Modal,
  KeyboardAvoidingView,
  ActivityIndicator,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
export const light = {
  bg: "#F2F5F0",
  card: "#FFFFFF",
  ink: "#172D31",
  muted: "#596B6A",
  line: "#DEE7E2",
  accent: "#116B53",
  tint: "#E4F1E9",
  danger: "#AD372C",
};
export const dark = {
  bg: "#0B1B22",
  card: "#142E34",
  ink: "#FFF9EA",
  muted: "#AAC4CF",
  line: "#2C4749",
  accent: "#8CE0BE",
  tint: "#214C40",
  danger: "#FF9C88",
};
export const Theme = createContext(light);
export type Icon = keyof typeof Ionicons.glyphMap;
export function T({
  children,
  size = 15,
  color,
  bold = false,
  center = false,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  bold?: boolean;
  center?: boolean;
}) {
  const c = useContext(Theme);
  return (
    <Text
      style={{
        fontSize: size,
        lineHeight: Math.ceil(size * 1.3),
        fontWeight: bold ? "700" : "400",
        color: color || c.ink,
        textAlign: center ? "center" : "left",
      }}
    >
      {children}
    </Text>
  );
}
export function Card({ children }: { children: ReactNode }) {
  const c = useContext(Theme);
  return (
    <View
      style={{
        padding: 17,
        borderRadius: 22,
        backgroundColor: c.card,
        gap: 12,
        borderWidth: 1,
        borderColor: c.line,
      }}
    >
      {children}
    </View>
  );
}
export function Row({
  name,
  note,
  value,
  icon,
  on,
  color,
}: {
  name: string;
  note?: string;
  value?: string;
  icon?: Icon;
  on?: () => void;
  color?: string;
}) {
  const c = useContext(Theme);
  return (
    <Pressable
      disabled={!on}
      accessibilityRole={on ? "button" : undefined}
      onPress={on}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 46,
        opacity: pressed ? 0.55 : 1,
      })}
    >
      {icon && (
        <View
          style={{ borderRadius: 14, padding: 10, backgroundColor: c.tint }}
        >
          <Ionicons name={icon} size={20} color={c.accent} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <T bold>{name}</T>
        {!!note && (
          <T color={c.muted} size={13}>
            {note}
          </T>
        )}
      </View>
      {!!value && (
        <View style={{ maxWidth: "48%" }}>
          <T bold color={color || c.accent}>
            {value}
          </T>
        </View>
      )}
      {on && <Ionicons name="chevron-forward" size={14} color={c.muted} />}
    </Pressable>
  );
}
export function Btn({
  name,
  on,
  primary = false,
}: {
  name: string;
  on: () => void;
  primary?: boolean;
}) {
  const c = useContext(Theme);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={on}
      style={({ pressed }) => ({
        minHeight: 46,
        justifyContent: "center",
        paddingHorizontal: 15,
        paddingVertical: 9,
        backgroundColor: primary ? c.accent : c.tint,
        borderRadius: 16,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <T center size={14} color={primary ? c.bg : c.accent} bold>
        {name}
      </T>
    </Pressable>
  );
}
export const Wrap = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: "row", gap: 7, flexWrap: "wrap" }}>
    {children}
  </View>
);
export type Values = Record<string, string>;
export type Field = [string, string, string?, Values?];
export type Dialog = {
  title: string;
  info?: string;
  fields: Field[];
  submit?: (v: Values) => unknown;
  actions?: [string, () => unknown][];
  label?: string;
};
export function Sheet({
  dialog: d,
  close,
  fr,
  fail,
}: {
  dialog: Dialog;
  close: () => void;
  fr: boolean;
  fail: () => void;
}) {
  const c = useContext(Theme),
    [busy, setBusy] = useState(false);
  const [state, set] = useState<Values>(
    Object.fromEntries(
      d.fields.map(([k, , v, options]) => [
        k,
        v ?? Object.keys(options || {})[0] ?? "",
      ]),
    ),
  );
  const run = async (action: () => unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      close();
    } catch {
      setBusy(false);
      fail();
    }
  };
  return (
    <Modal
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <KeyboardAvoidingView
        behavior="padding"
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "#05152299",
        }}
      >
        <View
          style={{
            backgroundColor: c.bg,
            paddingTop: 22,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            maxHeight: "92%",
            paddingHorizontal: 20,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={23} bold>
                {d.title}
              </T>
            </View>
            <Pressable
              disabled={busy}
              accessibilityLabel={fr ? "Fermer" : "Close"}
              onPress={close}
              hitSlop={10}
            >
              <Ionicons name="close-circle" color={c.muted} size={32} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              gap: 14,
              paddingBottom: 52,
              paddingTop: 18,
            }}
          >
            {!!d.info && <T color={c.muted}>{d.info}</T>}
            {d.fields.map(([key, title, , opts]) => (
              <View key={key} style={{ gap: 7 }}>
                <T size={14} bold>
                  {title}
                </T>
                {opts ? (
                  <Wrap>
                    {Object.entries(opts).map(([v, label]) => (
                      <Btn
                        key={v}
                        name={label}
                        on={() => set({ ...state, [key]: v })}
                        primary={state[key] === v}
                      />
                    ))}
                  </Wrap>
                ) : (
                  <TextInput
                    accessibilityLabel={title}
                    secureTextEntry={key === "secret"}
                    autoCapitalize={key === "secret" ? "none" : "sentences"}
                    keyboardType={
                      [
                        "amount",
                        "saved",
                        "rate",
                        "years",
                        "pay",
                        "room",
                        "hours",
                      ].includes(key)
                        ? "decimal-pad"
                        : "default"
                    }
                    value={state[key]}
                    onChangeText={(s) => set({ ...state, [key]: s })}
                    style={{
                      padding: 14,
                      borderRadius: 14,
                      color: c.ink,
                      fontSize: 17,
                      backgroundColor: c.card,
                      borderWidth: 1,
                      borderColor: c.line,
                    }}
                  />
                )}
              </View>
            ))}
            {busy ? (
              <ActivityIndicator color={c.accent} />
            ) : (
              <>
                {d.submit && (
                  <Btn
                    primary
                    name={d.label || (fr ? "Enregistrer" : "Save")}
                    on={() => run(() => d.submit!(state))}
                  />
                )}
                {d.actions?.map(([name, action]) => (
                  <Btn key={name} name={name} on={() => run(action)} />
                ))}
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
