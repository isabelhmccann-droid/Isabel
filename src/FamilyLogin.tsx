import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { authenticateAsync } from "expo-local-authentication";
import { cancelAllScheduledNotificationsAsync } from "expo-notifications";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  client,
  Family,
  household,
  resetPassword,
  verification,
} from "./family";
import { claimLegacy, needsMigration } from "./local";
import { Btn, Card, T, Theme, dark } from "./components/ui";
import App from "../App";
import config from "../app.json";

type Page = "login" | "create" | "confirm" | "forgot" | "reset";
const copper = "#E9AE8D",
  bg = "#241329";
const theme = {
  ...dark,
  bg,
  accent: copper,
  card: "#352039",
  tint: "#503151",
  line: "#64466B",
  muted: "#D9C2DD",
};
export default function FamilyLogin() {
  const [family, setFamily] = useState<Family>(),
    [legacy, setLegacy] = useState(false);
  const [fr, language] = useState(false),
    [page, setPage] = useState<Page>("login");
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [email, setEmail] = useState(""),
    [pass, setPass] = useState(""),
    [code, setCode] = useState(""),
    [message, say] = useState("");
  const t = (en: string, frText: string) => (fr ? frText : en);
  function go(next: Page) {
    setPass("");
    setCode("");
    say("");
    setPage(next);
  }
  useEffect(() => {
    let epoch = 0;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (!session) {
        epoch++;
        setFamily(undefined);
        setLegacy(false);
        setLoading(false);
        if (event === "SIGNED_OUT") {
          go("login");
          setEmail("");
          void cancelAllScheduledNotificationsAsync().catch(() => {});
        }
        return;
      }
      if (event !== "SIGNED_IN" && event !== "INITIAL_SESSION") return;
      const id = ++epoch,
        user = session.user;
      if (
        !user.email ||
        !user.email_confirmed_at ||
        !session.expires_at ||
        session.expires_at <= Date.now() / 1000
      ) {
        setLoading(false);
        return;
      }
      const account = household(user.id, user.email);
      void needsMigration(user.id)
        .then((found) => {
          if (id !== epoch) return;
          setLegacy(found);
          setFamily(account);
          setPass("");
          setCode("");
          say("");
        })
        .catch(() => say("Could not open encrypted storage."))
        .finally(() => setLoading(false));
    });
    const state = AppState.addEventListener("change", (s) => {
      if (s === "active") void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    });
    return () => {
      epoch++;
      data.subscription.unsubscribe();
      state.remove();
    };
  }, []);
  if (family && !legacy) return <App key={family.owner} family={family} />;
  const labels = {
    login: t("Sign in", "Connexion"),
    create: t("Create family account", "Créer un compte familial"),
    confirm: t("Confirm email", "Confirmer le courriel"),
    forgot: t("Send reset email", "Envoyer le courriel"),
    reset: t("Set new password", "Nouveau mot de passe"),
  };
  const verify = page === "confirm" || page === "reset",
    password = page !== "confirm" && page !== "forgot";
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      await action();
    } catch (e) {
      const status = (e as { status?: number }).status;
      say(
        status === 429
          ? t(
              "Too many attempts. Please wait before trying again.",
              "Trop de tentatives. Réessayez plus tard.",
            )
          : legacy
            ? t(
                "Device verification failed. Your original records are intact.",
                "Vérification impossible. Vos données sont intactes.",
              )
            : verify
              ? t(
                  "Check your email address and paste the latest unused link or code.",
                  "Collez le dernier lien ou code inutilisé et vérifiez le courriel.",
                )
              : t(
                  "Check your connection, email and password. Confirm your email before signing in.",
                  "Vérifiez la connexion, le courriel et le mot de passe. Confirmez le courriel avant la connexion.",
                ),
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    const address = email.trim();
    if (!address.includes("@") || (password && !pass)) throw Error();
    if ((page === "create" || page === "reset") && pass.length < 12) {
      say(t("Use at least 12 characters.", "Utilisez au moins 12 caractères."));
      return;
    }
    if (page === "reset") {
      await resetPassword(code, address, pass);
      go("login");
      say(
        t(
          "Password changed. Sign in again.",
          "Mot de passe modifié. Reconnectez-vous.",
        ),
      );
      return;
    }
    const auth = client.auth;
    if (page === "forgot") {
      const { error } = await auth.resetPasswordForEmail(address);
      if (error) throw error;
      go("reset");
      return;
    }
    const result =
      page === "create"
        ? await auth.signUp({ email: address, password: pass })
        : page === "confirm"
          ? await auth.verifyOtp(verification(code, address, "signup"))
          : await auth.signInWithPassword({ email: address, password: pass });
    if (result.error) throw result.error;
    if (page === "create" && !result.data.session) go("confirm");
  }
  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    secret = false,
  ) => (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={theme.muted}
      value={value}
      onChangeText={set}
      secureTextEntry={secret}
      editable={!busy}
      keyboardType={set === setEmail ? "email-address" : "default"}
      autoCorrect={false}
      autoCapitalize="none"
      style={{
        padding: 15,
        backgroundColor: bg,
        borderRadius: 13,
        color: "#FFF",
        fontSize: 16,
      }}
    />
  );
  return (
    <SafeAreaProvider>
      <Theme.Provider value={theme}>
        <SafeAreaView style={{ flex: 1, backgroundColor: bg }}>
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                flexGrow: 1,
                justifyContent: "center",
                padding: 22,
                gap: 18,
              }}
            >
              <View style={{ alignItems: "center", gap: 8 }}>
                <Ionicons name="moon" size={46} color={copper} />
                <T bold size={32} color={copper}>
                  {config.expo.name}
                </T>
                <T center>
                  {t(
                    "One family login for your household.",
                    "Une connexion pour toute la famille.",
                  )}
                </T>
              </View>
              <Card>
                {loading || busy ? (
                  <ActivityIndicator color={copper} />
                ) : family ? (
                  <>
                    <T bold>{family.email}</T>
                    <T>
                      {t(
                        "Bring the existing planner on this phone into this family? Verify your device to move it once. Starting fresh leaves it untouched.",
                        "Importer le plan de ce téléphone dans ce compte après vérification ? Un nouveau plan conserve les anciennes données à part.",
                      )}
                    </T>
                    <Btn
                      primary
                      name={t("Verify & import", "Vérifier et importer")}
                      on={() =>
                        void run(async () => {
                          if (!(await authenticateAsync()).success)
                            throw Error();
                          await claimLegacy(family.owner);
                          setLegacy(false);
                        })
                      }
                    />
                    <Btn
                      name={t("Start fresh", "Commencer à zéro")}
                      on={() => setLegacy(false)}
                    />
                    <Btn
                      name={t("Sign out", "Déconnexion")}
                      on={() => void run(family.signOut)}
                    />
                  </>
                ) : (
                  <>
                    <T bold size={22}>
                      {labels[page]}
                    </T>
                    {verify && (
                      <T color={theme.muted}>
                        {t(
                          "In the email, long-press the button and copy its link without opening it. Paste the link or emailed code below.",
                          "Dans le courriel, maintenez le bouton pour copier son lien sans l’ouvrir. Collez le lien ou le code ici.",
                        )}
                      </T>
                    )}
                    {field(
                      t("Family email", "Courriel familial"),
                      email,
                      setEmail,
                    )}
                    {verify &&
                      field(
                        t("Email link or code", "Lien ou code"),
                        code,
                        setCode,
                        true,
                      )}
                    {password &&
                      field(
                        page === "login"
                          ? t("Password", "Mot de passe")
                          : t(
                              "Password · 12+ characters",
                              "Mot de passe · 12 caractères ou plus",
                            ),
                        pass,
                        setPass,
                        true,
                      )}
                    <Btn
                      primary
                      name={labels[page]}
                      on={() => void run(submit)}
                    />
                    {page === "login" ? (
                      <>
                        <Btn name={labels.create} on={() => go("create")} />
                        <Btn
                          name={t("Forgot password?", "Mot de passe oublié ?")}
                          on={() => go("forgot")}
                        />
                        <Btn name={labels.confirm} on={() => go("confirm")} />
                      </>
                    ) : (
                      <Btn
                        name={t("Back to sign in", "Retour à la connexion")}
                        on={() => go("login")}
                      />
                    )}
                    {page === "forgot" && (
                      <Btn
                        name={t("I have a reset link", "J’ai le lien")}
                        on={() => go("reset")}
                      />
                    )}
                    {page === "confirm" && (
                      <Btn
                        name={t("Resend email", "Renvoyer le courriel")}
                        on={() =>
                          void run(async () => {
                            const { error } = await client.auth.resend({
                              type: "signup",
                              email: email.trim(),
                            });
                            if (error) throw error;
                            say(
                              t(
                                "Check your inbox.",
                                "Vérifiez votre boîte de réception.",
                              ),
                            );
                          })
                        }
                      />
                    )}
                  </>
                )}
                {!!message && (
                  <T center color={copper}>
                    {message}
                  </T>
                )}
              </Card>
              <Btn
                name={fr ? "English" : "Français"}
                on={() => language(!fr)}
              />
              <T center size={13} color={copper}>
                Developed by Alan &amp; Isabel McCann
              </T>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Theme.Provider>
    </SafeAreaProvider>
  );
}
