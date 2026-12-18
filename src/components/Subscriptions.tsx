import React, { useContext, useState } from "react";
import { View } from "react-native";
import { Entry, Data, sum } from "../model";
import { daysIn } from "../planner";
import { annual, renewals } from "../renewals";
import { Btn, Card, Row, T, Theme, Wrap } from "./ui";

export function Subscriptions({
  d,
  today,
  open,
  add,
  money,
  pretty,
  settings,
}: {
  d: Data;
  today: string;
  open: (e: Entry) => void;
  add: () => void;
  money: (n: number) => string;
  pretty: (s: string) => string;
  settings: () => void;
}) {
  const c = useContext(Theme),
    t = (a: string, b: string) => (d.fr ? b : a);
  const [selected, select] = useState<string[]>([]),
    [expanded, expand] = useState(false);
  const { active, inactive, monthly, yearly, next30, paid, upcoming } =
    renewals(d, today);
  const saved = sum(active.filter((x) => selected.includes(x.id)).map(annual));
  const cadence: Record<string, string> = {
    weekly: t("Weekly", "Chaque semaine"),
    biweekly: t("Every 2 weeks", "Aux 2 semaines"),
    monthly: t("Monthly", "Chaque mois"),
    quarterly: t("Quarterly", "Trimestriel"),
    yearly: t("Yearly", "Annuel"),
  };
  function row(e: Entry) {
    const days = daysIn({ start: today, end: e.date }) - 1;
    const due =
      days < 0
        ? t("Overdue", "En retard")
        : days === 0
          ? t("Today", "Aujourd’hui")
          : pretty(e.date);
    const when = e.done
      ? e.subscription?.state === "paused"
        ? t("Paused", "En pause")
        : t("Cancelled", "Résilié")
      : (e.subscription?.trial ? t("Trial ends · ", "Fin de l’essai · ") : "") +
        due;
    return (
      <Row
        key={e.id}
        name={e.name}
        icon={e.done ? "pause-outline" : "repeat-outline"}
        value={money(e.amount)}
        note={
          when +
          " · " +
          cadence[e.repeat] +
          (e.person
            ? " · " + (d.people.find((x) => x.id === e.person)?.name || "")
            : "")
        }
        color={!e.done && days < 0 ? c.danger : c.accent}
        on={() => open(e)}
      />
    );
  }
  return (
    <>
      <View
        style={{
          backgroundColor: "#29172F",
          padding: 21,
          borderRadius: 24,
          gap: 10,
        }}
      >
        <T color="#F1B99C" bold size={13}>
          {t("MONTHLY AVERAGE", "MOYENNE MENSUELLE") + "   /   CAD"}
        </T>
        <T color="#FFF6EE" size={34} bold>
          {money(monthly)}
        </T>
        <T color="#E8CBDD">
          {active.length +
            " " +
            t("active", "actifs") +
            "   ·   " +
            money(yearly) +
            t(" per year", " par an")}
        </T>
        <View
          style={{ backgroundColor: "#573554", height: 1, marginVertical: 4 }}
        />
        <View style={{ flexDirection: "row", gap: 12 }}>
          {[
            [t("Next 30 days", "30 prochains jours"), money(next30)],
            [t("Paid this month", "Payé ce mois"), money(paid)],
          ].map(([name, value]) => (
            <View key={name} style={{ flex: 1, gap: 5 }}>
              <T color="#E8CBDD" size={13}>
                {name}
              </T>
              <T color="#FFF6EE" bold size={19}>
                {value}
              </T>
            </View>
          ))}
        </View>
      </View>
      <Btn
        primary
        name={t("Add subscription", "Ajouter un abonnement")}
        on={add}
      />
      <Card>
        <T bold size={20}>
          {t("Renewals", "Renouvellements")}
        </T>
        {!active.length && (
          <T color={c.muted}>
            {t(
              "Add a membership, streaming plan or free trial. Use the first charge date for a trial.",
              "Ajoutez un forfait ou un essai gratuit. Indiquez la date du premier paiement.",
            )}
          </T>
        )}
        {active.map(row)}
        {!!upcoming.length && (
          <Btn
            name={
              (expanded
                ? t("Hide schedule", "Masquer les dates")
                : t("Next 30 days", "30 prochains jours")) +
              " · " +
              upcoming.length
            }
            on={() => expand(!expanded)}
          />
        )}
        {expanded &&
          upcoming.map(({ e, date }) => (
            <Row
              key={e.id + date}
              name={pretty(date)}
              note={e.name}
              value={money(e.amount)}
            />
          ))}
        <Row
          icon="notifications-outline"
          name={
            d.notify
              ? t("Reminders on", "Rappels activés")
              : t(
                  "Enable reminders in Settings",
                  "Activer les rappels dans Réglages",
                )
          }
          note={t(
            "Choose a notice period for each plan. Open the app monthly to refresh reminders.",
            "Réglez le préavis de chaque forfait. Ouvrez l’appli chaque mois pour actualiser les rappels.",
          )}
          on={settings}
        />
      </Card>
      {!!active.length && (
        <Card>
          <T bold size={20}>
            {t("What could you save?", "Économies possibles")}
          </T>
          <T color={c.muted}>
            {t(
              "Select plans to preview annual savings. Estimates use 52 weeks or 26 two-week payments. Your plan stays unchanged.",
              "Sélectionnez des forfaits pour estimer les économies sur 52 semaines ou 26 quinzaines. Le plan reste inchangé.",
            )}
          </T>
          <Wrap>
            {active.map((e) => (
              <Btn
                key={e.id}
                name={e.name}
                primary={selected.includes(e.id)}
                on={() =>
                  select((ids) =>
                    ids.includes(e.id)
                      ? ids.filter((id) => id !== e.id)
                      : [...ids, e.id],
                  )
                }
              />
            ))}
          </Wrap>
          <Row
            name={t("Annual savings", "Économies annuelles")}
            value={money(saved)}
          />
          <Row
            name={t("New monthly average", "Nouvelle moyenne")}
            value={money(Math.round((yearly - saved) / 12))}
          />
        </Card>
      )}
      {!!inactive.length && (
        <Card>
          <T bold size={19}>
            {t("Paused & cancelled", "En pause et résiliés")}
          </T>
          {inactive.map(row)}
        </Card>
      )}
      <T color={c.muted} size={13}>
        {t(
          "Tracking only. Manage billing and cancellations with the provider.",
          "Suivi seulement. Gérez les paiements et résiliations auprès du fournisseur.",
        )}
      </T>
    </>
  );
}
