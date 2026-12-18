import {Subscriptions} from "./src/components/Subscriptions";
import {budgetPace} from "./src/renewals";
import type {Family} from "./src/family";
import React, { useEffect, useState, useRef, useMemo } from "react";
import {
  View,
  ScrollView,
  Pressable,
  Alert,
  AppState,
  useColorScheme,
  ActivityIndicator,
  Linking,
  TextInput,
  Text,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Ionicons from "@expo/vector-icons/Ionicons";
import { randomUUID } from "expo-crypto";
import { Calendar, CalendarEvent } from "expo-calendar";
import { authenticateAsync } from "expo-local-authentication";
import { requestPermissionsAsync } from "expo-notifications";
import {
  T,
  Theme,
  light,
  dark,
  Card,
  Row,
  Wrap,
  Btn,
  Sheet,
  Dialog,
  Field,
  Values,
  Icon,
} from "./src/components/ui";
import {
  Data,
  Account,
  Entry,
  Person,
  Tx,
  initial,
  summary,
  subscriptions,
  possibleTransfer,
  next,
  day,
  iso,
  shift,
  complete,
  dates,
  rates,
  kinds,
  debt,
  balance,
  posted,
  sum,
  merge,
  mortgage,
  payoff,
} from "./src/model";
import {candidates, reconcile, undoMatch, possibleDuplicate, importReview} from "./src/reconciliation";
import { load, save, backup, restore, pickStatement } from "./src/local";
import { reminders } from "./src/reminders";
import { statement, pdfStatement, ImportOptions } from "./src/import";
import * as bank from "./src/bank";
import { FinanceDashboard } from "./src/components/FinanceDashboard";
import { FamilyAgenda } from "./src/components/FamilyAgenda";
import { Period, DateRange, periodRange, makePlan, includesDate, PlannedFlow } from "./src/planner";
import defaults from "./src/benefits.json";
import {download} from "./src/online";
import holidays from "./src/holidays.json";

const keys = (xs: readonly string[]) =>
  Object.fromEntries(xs.map((x) => [x, x]));
const num = (s: string) => {
  const n = Number(s?.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 1e10) throw Error();
  return n;
};
const cents = (s: string) => {
  const value = (s || "0").trim().replace(",", ".");
  if (!/^(?:[0-9]+(?:\.[0-9]{0,2})?|\.[0-9]{1,2})$/.test(value)) throw Error();
  return Math.round(num(value) * 100);
};
const required = (s: string) => {
  if (!s?.trim()) throw Error();
  return s.trim();
};
const valid = (s: string) => {
  if (iso(day(s)) !== s || !/^20\d\d-\d\d-\d\d$/.test(s)) throw Error();
  return s;
};
const replace = <A extends { id: string }>(list: A[], a: A) => [
  a,
  ...list.filter((b) => a.id !== b.id),
];
const icons: Icon[] = [
  "sunny-outline",
  "wallet-outline",
  "calendar-outline",
  "people-outline",
  "basket-outline",
];
const palette = ["#107B69", "#A1632A", "#5064BC", "#A34E6D"];
const statusDate = (d: Date) =>
  d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export default function App({family}: {family:Family}) {
  const [d, set] = useState<Data>(initial),
    latest = useRef(d),
    [ready, start] = useState(false),
    [locked, lock] = useState(true),
    [fatal, stop] = useState(false);
  const [dialogId, bump] = useState(0);
  const [financialPeriod, setFinancialPeriod] = useState<Period>("month"), [financialOffset, setFinancialOffset] = useState(0);
  const [activityQuery, setActivityQuery] = useState(""), [activityKind, setActivityKind] = useState<"all"|"in"|"out"|"transfer"|"pending">("all");
  const [activityRange, setActivityRange] = useState<DateRange>(), [activityCategory, setActivityCategory] = useState(""), [activityAccount, setActivityAccount] = useState("");
  const [shoppingFilter, setShoppingFilter] = useState<"all"|"open"|"done">("all");
  const [tab, go] = useState(0),
    [section, show] = useState(0),
    [modal, open] = useState<Dialog>(),
    [hidden, hide] = useState(false);
  const [now, tick] = useState(Date.now()),
    [selected, select] = useState(iso()),
    [events, list] = useState<CalendarEvent[]>([]),
    [calError, warn] = useState(false),
    [limit, more] = useState(25);
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null),
    syncing = useRef(false),
    [busy, spin] = useState(false);
  const scheme = useColorScheme(),
    c = (d.theme === "auto" ? scheme : d.theme) === "dark" ? dark : light;
  const today = iso(new Date(now)),
    fr = d.fr,
    t = (a: string, b: string) => (fr ? b : a),
    locale = fr ? "fr-CA" : "en-CA";
  const benefits:Record<string,string[]>=d.reference?.calendar??defaults;
  const [network,networkState]=useState<"checking"|"online"|"offline"|"partial">("checking")
  const activeRequest=useRef(false)
  const rate=d.reference?.rate
  const financialRange = useMemo(()=>periodRange(today,financialPeriod,financialOffset),[today,financialPeriod,financialOffset]);
  const financialPlan = useMemo(()=>makePlan(d,today,financialRange,benefits),[d,today,financialRange]);
  const money = (v: number, usd = false) =>
    hidden
      ? "••••"
      : (v / 100).toLocaleString(locale, {
          style: "currency",
          currency: usd ? "USD" : "CAD",
        });
  const pretty = (date: string) =>
    day(date).toLocaleDateString(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  const fail = () =>
    Alert.alert(
      t("Could not finish", "Opération impossible"),
      t(
        "Check the information, permissions and connection.",
        "Vérifiez les données, les autorisations et la connexion.",
      ),
    );
  const change = (patch: Partial<Data>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    set(next);
    save(next,family.owner).catch(() => stop(true));
  };
  useEffect(() => {
    load(family.owner)
      .then((x) => {
        latest.current = x;
        set(x);
        lock(x.lock);
        start(true);
      })
      .catch(() => stop(true));
    const timer = setInterval(() => tick(Date.now()), 60000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && latest.current.lock) {
        lock(true);
        open(undefined);
      }
      if (state === "active") tick(Date.now());
    });
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (ready) {
      const timeout = setTimeout(
        () => reminders(latest.current).catch(fail),
        750,
      );
      return () => clearTimeout(timeout);
    }
  }, [ready, d.entries, d.notify, fr, today]);
  useEffect(() => {
    ref.current?.scrollTo({ y: 0, animated: false });
  }, [tab, section]);
  useEffect(() => {
    let active = true;
    list([]);
    warn(false);
    if (d.calendar && ready && !locked) {
      const start = day(selected);
      start.setDate(1);
      start.setHours(0);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
      CalendarEvent.list(
        [d.calendar],
        new Date(Math.min(+start, +day(shift(today, -1)))),
        new Date(Math.max(+end, +day(shift(today, 1)))),
      )
        .then((rows) => {
          if (active) list(rows);
        })
        .catch(() => {
          if (active) warn(true);
        });
    }
    return () => {
      active = false;
    };
  }, [d.calendar, now, selected.slice(0, 7), ready, locked]);
  async function updateReference(){
    if(activeRequest.current)return
    activeRequest.current=true
    networkState("checking")
    try{
      const {reference,partial}=await download(latest.current.reference)
      change({reference})
      networkState(partial?"partial":"online")
    } catch {
      networkState("offline")
    } finally {activeRequest.current=false}
  }
  useEffect(()=>{
    if(ready&&!locked)void updateReference()
  },[ready,locked,Math.floor(now/3600000)])
  async function refresh(checkOnly = false) {
    if (syncing.current) return;
    syncing.current = true;
    spin(true);
    try {
      for (const l of latest.current.links) {
        try {
          if (
            checkOnly &&
            l.updated &&
            Date.now() - Date.parse(l.updated) < 14400000 &&
            !(await bank.changed(l))
          )
            continue;
          const apply = await bank.sync(l);
          change(apply(latest.current));
        } catch {
          change({
            links: latest.current.links.map((x) =>
              x.id === l.id ? { ...x, error: true } : x,
            ),
          });
        }
      }
    } finally {
      syncing.current = false;
      spin(false);
    }
  }
  useEffect(() => {
    if (bank.configured && ready && !locked && d.links.length > 0) void refresh(true);
  }, [ready, locked, Math.floor(now / 900000)]);
  const unlock = async () => {
    if (
      (
        await authenticateAsync({
          promptMessage: t("Unlock BreadWinner", "Déverrouiller BreadWinner"),
        })
      ).success
    )
      lock(false);
  };
  if (fatal || !ready || locked)
    return (
      <SafeAreaProvider>
        <SafeAreaView style={{flex:1,backgroundColor:"#241329"}}>
          <StatusBar style="light"/>
          <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:"center",padding:30,gap:20}}>
            <View style={{alignItems:"center",gap:12}}>
              <View style={{width:104,height:104,borderRadius:26,backgroundColor:"#38203F",borderWidth:1,borderColor:"#D49A80",alignItems:"center",justifyContent:"center"}}><Ionicons name="moon" size={48} color="#D49A80"/><Text style={{color:"#D49A80",fontWeight:"900",fontSize:24}}>BW</Text></View>
              <Text style={{color:"#D49A80",fontSize:34,fontWeight:"800",letterSpacing:2,textAlign:"center"}}>BreadWinner</Text>
              <Text style={{color:"#D49A80",fontSize:11,letterSpacing:2,textAlign:"center"}}>PRIVATE HOUSEHOLD FINANCE</Text>
              <Text style={{color:"#ffffff",fontSize:25,fontWeight:"700",textAlign:"center"}}>Earn. Plan. Prosper.</Text>
              <Text style={{color:"#C3A7C9",textAlign:"center",lineHeight:22}}>One household. One financial home.</Text>
            </View>
            {fatal ? <Text style={{color:"#ffffff",textAlign:"center"}}>Encrypted storage unavailable. Reopen the app.</Text> : ready ?
              <Pressable accessibilityRole="button" onPress={()=>unlock().catch(fail)} style={{backgroundColor:"#D49A80",borderRadius:16,padding:18,alignItems:"center"}}>
                <Text style={{color:"#241329",fontWeight:"800",fontSize:16}}>Unlock household</Text>
              </Pressable> : <ActivityIndicator color="#D49A80"/>}
            <Text style={{color:"#C3A7C9",textAlign:"center",fontSize:12}}>Private household organizer, not a financial institution.</Text>
            <Text style={{color:"#D49A80",textAlign:"center",fontSize:13}}>Developed by Alan &amp; Isabel McCann</Text>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  const m = summary(d, today, benefits),
    tabs = [
      t("Today", "Accueil"),
      t("Money", "Argent"),
      t("Calendar", "Agenda"),
      t("Family", "Famille"),
      t("Shopping", "Achats"),
    ];
  const label = {
    bill: t("Bill", "Facture"),
    pay: t("Payday", "Paie"),
    task: t("Chore", "Tâche"),
    event: t("Activity", "Activité"),
    item: t("Shopping item", "Article"),
    budget: t("Budget", "Budget"),
    goal: t("Savings goal", "Épargne"),
  };
  const cats: Values = {
    Groceries: t("Groceries", "Épicerie"),
    Housing: t("Housing", "Logement"),
    Utilities: t("Utilities", "Services"),
    Transport: "Transport",
    Dining: t("Dining", "Resto"),
    Subscriptions: t("Subscriptions", "Abonnements"),
    Childcare: t("Childcare","Garde d’enfants"),
    Health: t("Health","Santé"),
    Leisure: t("Leisure","Loisirs"),
    Insurance: t("Insurance","Assurances"),
    Other: t("Other", "Autre"),
    Interac: "Interac",
    Transfer: t("Transfer / card payment", "Virement / carte"),
  };
  const types: Values = {
    ...keys(kinds),
    Cash: t("Chequing", "Chèques"),
    Savings: t("Savings", "Épargne"),
    Card: t("Credit card", "Carte"),
    Mortgage: t("Mortgage", "Hypothèque"),
    Student: t("Student loan", "Prêt étudiant"),
    LOC: t("Credit line", "Marge"),
    Loan: t("Loan", "Prêt"),
    Investment: t("Investments", "Placements"),
    ...(fr
      ? { TFSA: "CELI", RRSP: "REER", FHSA: "CELIAPP", RESP: "REEE" }
      : {}),
  };
  const people = {
    "": t("Everyone", "Tous"),
    ...Object.fromEntries(d.people.map((p) => [p.id, p.name])),
  } as Values;
  const name = t("Name", "Nom"),
    amount = t("Amount", "Montant"),
    date = t("Date · YYYY-MM-DD", "Date · AAAA-MM-JJ"),
    del = t("Delete", "Supprimer"),
    add = t("Add", "Ajouter"),
    edit = t("Edit", "Modifier"),
    category = t("Category", "Catégorie"),
    account = t("Account", "Compte");
  const yes = { no: t("No", "Non"), yes: t("Yes", "Oui") };
  const manual = Object.fromEntries(
    d.accounts.filter((a) => !a.bank).map((a) => [a.id, a.name]),
  );
  const confirm = (title: string, action: () => void) =>
    Alert.alert(title, t("This cannot be undone.", "Action irréversible."), [
      { text: t("Cancel", "Annuler") },
      {
        text: t("Confirm", "Confirmer"),
        style: "destructive",
        onPress: action,
      },
    ]);
  const ask = (dialog: Dialog) => {
    bump((i) => i + 1);
    open(dialog);
  };
  const jump = (i: number, s = 0) => {
    go(i);
    show(s);
  };
  const menu = (
    title: string,
    actions: NonNullable<Dialog["actions"]>,
    info?: string,
  ) => ask({ title, actions, fields: [], info });
  const title = (x: string) => (
    <T size={20} bold>
      {x}
    </T>
  );
  const note = (x: string) => (
    <T color={c.muted} size={14}>
      {x}
    </T>
  );
  const person = (p?: Person) =>
    ask({
      title: t("Family member", "Membre de la famille"),
      fields: [
        ["name", name, p?.name],
        [
          "status",
          t("Where are they? Optional", "Lieu actuel (facultatif)"),
          p?.status,
        ],
        ["hours", t("Status duration in hours", "Durée en heures"), "2"],
      ],
      submit: (v) =>
        change({
          people: replace(d.people, {
            id: p?.id || randomUUID(),
            name: required(v.name),
            status: v.status,
            until: Date.now() + num(v.hours) * 3600000,
          }),
        }),
      actions: p
        ? [
            [
              del,
              () =>
                confirm(del, () =>
                  change({
                    people: d.people.filter((a) => a.id !== p.id),
                    entries: d.entries.map((e) =>
                      e.person === p.id
                        ? { ...e, person: "", rotate: false }
                        : e,
                    ),
                  }),
                ),
            ],
          ]
        : [],
    });
  function subscription(e?:Entry,suggestion?:Tx){
    const state=e?.subscription?.state;
    const renew=e?.date|| (suggestion?next(suggestion.date,"monthly"):today);
    ask({
      title:t("Subscription","Abonnement"),
      info:t("Enter the next charge, including tax. For a trial, enter the first paid date and price. Changes here only affect your planner.","Indiquez le prochain paiement avec taxes. Pour un essai, indiquez la première date payante et le prix. Seul votre plan est modifié."),
      fields:[
       ["name",name,e?.name||suggestion?.name],
       ["amount",amount+" CAD",e?String(e.amount/100):suggestion?String(-suggestion.amount/100):""],
       ["date",t("Next charge · YYYY-MM-DD","Prochain débit · AAAA-MM-JJ"),e?.done&&renew<today?today:renew],
       ["repeat",t("Billing cycle","Fréquence"),e?.repeat||"monthly",{weekly:t("Weekly","Hebdomadaire"),biweekly:t("Every 2 weeks","Aux 2 semaines"),monthly:t("Monthly","Mensuel"),quarterly:t("Quarterly","Trimestriel"),yearly:t("Yearly","Annuel")}],
       ["trial",t("Free trial","Essai gratuit"),e?.subscription?.trial?"yes":"no",yes],
       ["notice",t("Reminder before renewal","Rappel avant renouvellement"),String(e?.subscription?.notice??3),{"0":t("Off","Non"),"1":t("1 day","1 jour"),"3":t("3 days","3 jours"),"7":t("7 days","7 jours")}],
       ["person",t("Assigned to","Responsable"),e?.person,people],
      ],
      label:e?.done?t("Resume tracking","Reprendre le suivi"):undefined,
      submit:v=>{
        const price=cents(v.amount);
        if(!price||e&&!latest.current.entries.includes(e))throw Error();
        const x:Entry={id:e?.id||randomUUID(),type:"bill",name:required(v.name),amount:price,date:valid(v.date),repeat:v.repeat,person:v.person,place:"",
          saved:e?.date===v.date&&e.repeat===v.repeat?e.saved:0,subscription:{trial:v.trial==="yes",notice:Number(v.notice),state:"active"}};
        change({entries:replace(latest.current.entries,x)});
      },
      actions:state&&e?[[del,()=>confirm(del,()=>change({entries:latest.current.entries.filter(a=>a.id!==e.id)}))]]:[]
    });
  }
  function entry(type: Entry["type"], e?: Entry) {
    if(e?.subscription)return subscription(e);
    const fields: Field[] = [
      type === "budget"
        ? ["name", category, e?.name, Object.fromEntries(Object.entries(cats).filter(([key])=>key!=="Transfer"))]
        : ["name", name, e?.name],
    ];
    if (type !== "task")
      fields.push(["amount", type==="budget"?t("Monthly limit · CAD","Limite mensuelle · CAD"):amount + " CAD", e ? String(e.amount / 100) : ""]);
    if (type === "goal")
      fields.push([
        "saved",
        t("Reserved from cash", "Réservé sur les liquidités"),
        String((e?.saved || 0) / 100),
      ]);
    if (!["budget", "item"].includes(type))
      fields.push(["date", date, e?.date || (tab === 2 ? selected : today)]);
    if (["task", "bill", "pay"].includes(type))
      fields.push([
        "repeat",
        t("Repeat", "Fréquence"),
        e?.repeat,
        {
          once: t("Once", "Une fois"),
          daily: t("Daily", "Chaque jour"),
          weekly: t("Weekly", "Chaque semaine"),
          biweekly: t("Every 2 weeks", "Aux 2 semaines"),
          twice: t("15th & month end", "15 et fin du mois"),
          monthly: t("Monthly", "Chaque mois"),
        },
      ]);
    if (type === "task" || type === "event" || type === "bill")
      fields.push([
        "person",
        t("Assigned to", "Responsable"),
        e?.person,
        people,
      ]);
    if (type === "task")
      fields.push([
        "rotate",
        t("Rotate", "À tour de rôle"),
        e?.rotate ? "yes" : "no",
        yes,
      ]);
    if (type === "event")
      fields.push(
        ["time", t("Start · HH:mm", "Début · HH:mm"), e?.time || "09:00"],
        ["end", t("End · HH:mm", "Fin · HH:mm"), e?.end || "10:00"],
        ["place", t("Location", "Lieu"), e?.place],
      );
    if (type === "item")
      fields.push(["place", t("Quantity", "Quantité"), e?.place || "1"]);
    ask({
      title: label[type],
      fields,
      submit: (v) => {
        if (
          type === "event" &&
          (![v.time, v.end].every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) ||
            v.end <= v.time)
        )
          throw Error();
        if (
          ["bill", "pay", "goal", "budget"].includes(type) &&
          !cents(v.amount)
        )
          throw Error();
        if(type==="budget"&&(v.name==="Transfer"||latest.current.entries.some(a=>a.type==="budget"&&!a.done&&a.id!==e?.id&&a.name===v.name))){
          Alert.alert(t("Choose another category","Choisissez une autre catégorie"),t("Edit the existing limit from Plan. Transfers cannot have a spending limit.","Modifiez la limite existante dans Plan. Les virements sont exclus."));return;
        }
        const x: Entry = {
          type,
          name: required(v.name),
          id: e?.id || randomUUID(),
          amount: cents(v.amount),
          date: valid(v.date || today),
          person: v.person || "",
          place: v.place || "",
          repeat: v.repeat || "once",
          rotate: v.rotate === "yes",
          saved: cents(v.saved),
          time: v.time,
          end: v.end,
        };
        change({ entries: replace(d.entries, x) });
      },
      actions: e
        ? [
            [
              del,
              () =>
                confirm(del, () =>
                  change({ entries: d.entries.filter((a) => a.id !== e.id) }),
                ),
            ],
          ]
        : [],
    });
  }
  function transaction(income = false, e?: Entry, shopping = false) {
    const items = d.entries.filter((x) => x.type === "item" && x.done);
    const estimate = e?.amount ?? sum(items.map((i) => i.amount));
    const matches =
      e || shopping ? candidates(d, today, income ? estimate : -estimate) : [];
    const names = new Map(d.accounts.map((a) => [a.id, a.name]));
    const matchLabel = (x: Tx) =>
      [
        x.name,
        money(x.amount, !!d.accounts.find((a) => a.id === x.account)?.usd),
        x.date,
        names.get(x.account),
      ].join(" · ");
    const matchExisting = (id: string, actual = estimate) => {
      const current = latest.current;
      if (e) {
        change(reconcile(current, today, e, id));
        return;
      }
      const selected = candidates(current, today, -actual).find(
        (x) => x.id === id,
      );
      if (
        !selected ||
        !shopping ||
        !items.length ||
        !items.every((i) => current.entries.includes(i))
      )
        throw Error();
      change({
        tx: current.tx.map((x) =>
          x === selected
            ? {
                ...x,
                match: randomUUID(),
                priorCategory: x.category,
                category: "Groceries",
              }
            : x,
        ),
        entries: current.entries.filter((x) => !items.includes(x)),
      });
    };
    const create = () => {
      const fields: Field[] = [
        ["name", name, e?.name || (shopping ? cats.Groceries : "")],
        [
          "amount",
          amount,
          e
            ? String(e.amount / 100)
            : shopping
              ? String(sum(items.map((i) => i.amount)) / 100)
              : "",
        ],
        ["date", date, today],
        ["account", account, "wallet", manual],
        ["category", category, shopping ? "Groceries" : e?.subscription?"Subscriptions":"Other", cats],
      ];
      ask({
        title: income ? t("Income", "Revenu") : t("Expense", "Dépense"),
        info: e
          ? t(
              "Enter the full scheduled amount. Edit the plan first if it changed.",
              "Saisissez le montant prévu en entier. Modifiez le plan si le montant a changé.",
            )
          : undefined,
        fields,
        submit: (v) => {
          const amount = cents(v.amount) * (income ? 1 : -1);
          const a = latest.current.accounts.find(
            (x) => x.id === v.account && !x.bank,
          );
          if (
            !a ||
            !amount ||
            valid(v.date) > today ||
            ((e || shopping) && (a.usd || v.category === "Transfer"))
          )
            throw Error();
          if (e && Math.abs(amount) !== e.amount) {
            Alert.alert(
              t("Amount differs from plan", "Montant différent du plan"),
              t(
                "Nothing was saved. Edit the scheduled amount first.",
                "Aucun changement. Modifiez d’abord le montant prévu.",
              ),
            );
            return;
          }
          const row: Tx = {
            id: randomUUID(),
            name: required(v.name),
            amount,
            date: v.date,
            account: v.account,
            category: v.category,
          };
          const commit = () => {
            const current = latest.current;
            if (
              !current.accounts.includes(a) ||
              current.tx.some((x) => x.id === row.id)
            )
              throw Error();
            if (
              shopping &&
              (!items.length ||
                !items.every((i) => current.entries.includes(i)))
            )
              throw Error();
            const tx = [
              shopping ? { ...row, match: randomUUID() } : row,
              ...current.tx,
            ];
            if (e) change(reconcile({ ...current, tx }, today, e, row.id));
            else
              change({
                tx,
                entries: shopping
                  ? current.entries.filter((x) => !items.includes(x))
                  : current.entries,
              });
          };
          const existing = shopping
            ? candidates(latest.current, today, amount)
            : [];
          if (shopping && Math.abs(amount) !== estimate && existing.length) {
            ask({
              title: t("Match checkout total", "Associer le total des achats"),
              fields: [
                [
                  "match",
                  cats.Groceries,
                  "",
                  {
                    "": t("Choose a payment", "Choisir une opération"),
                    ...Object.fromEntries(
                      existing.map((x) => [x.id, matchLabel(x)]),
                    ),
                  },
                ],
              ],
              label: t(
                "Use existing transaction",
                "Utiliser l’opération existante",
              ),
              submit: (r) => matchExisting(required(r.match), Math.abs(amount)),
              actions: [
                [
                  t(
                    "Add a separate transaction",
                    "Ajouter une opération distincte",
                  ),
                  commit,
                ],
              ],
            });
            return;
          }
          const duplicate = possibleDuplicate(latest.current.tx, row);
          if (duplicate) {
            const actions: NonNullable<Dialog["actions"]> = [];
            if (
              (e || shopping) &&
              Math.abs(amount) === estimate &&
              candidates(latest.current, today, amount).some(
                (x) => x.id === duplicate.id,
              )
            ) {
              actions.push([
                t("Use existing transaction", "Utiliser l’opération existante"),
                () => matchExisting(duplicate.id),
              ]);
            }
            actions.push([
              t(
                "Add a separate transaction",
                "Ajouter une opération distincte",
              ),
              commit,
            ]);
            menu(
              t("Possible duplicate", "Doublon possible"),
              actions,
              matchLabel(duplicate),
            );
          } else commit();
        },
      });
    };
    if (!matches.length) {
      create();
      return;
    }
    ask({
      title: t("Match a transaction", "Associer une opération"),
      info: t(
        "Choose an existing posted payment or record a separate transaction.",
        "Choisissez une opération comptabilisée ou créez une opération distincte.",
      ),
      fields: [
        [
          "match",
          e?.name || cats.Groceries,
          "",
          {
            "": t("Choose a payment", "Choisir une opération"),
            ...Object.fromEntries(matches.map((x) => [x.id, matchLabel(x)])),
          },
        ],
      ],
      label: t("Use existing transaction", "Utiliser l’opération existante"),
      submit: (v) => matchExisting(required(v.match)),
      actions: [[t("New transaction", "Nouvelle opération"), create]],
    });
  }
  function deleteManualAccount(a: Account) {
    if (latest.current.tx.some((x) => x.account === a.id && x.match)) {
      Alert.alert(
        t("Account has matched payments", "Compte avec des paiements associés"),
        t(
          "Undo the matches in Activity before deleting this account.",
          "Annulez les associations dans Opérations avant de supprimer ce compte.",
        ),
      );
      return;
    }
    confirm(
      t(
        "Delete account and its transactions?",
        "Supprimer le compte et ses opérations ?",
      ),
      () =>
        change({
          accounts: latest.current.accounts.filter((b) => b.id !== a.id),
          tx: latest.current.tx.filter((x) => x.account !== a.id),
        }),
    );
  }
  function editAccount(a?: Account) {
    const fields: Field[] = [
      ["name", name, a?.name],
      ["kind", t("Type", "Type"), a?.kind, types],
      [
        "usd",
        t("Currency", "Devise"),
        a?.usd ? "USD" : "CAD",
        keys(["CAD", "USD"]),
      ],
      [
        "amount",
        t("Opening balance or amount owed", "Solde initial ou dette"),
        String(Math.abs(a?.balance || 0) / 100),
      ],
      ["rate", t("Annual interest %", "Intérêt annuel %"), String(a?.apr || 0)],
      [
        "pay",
        t("Monthly payment", "Paiement mensuel"),
        String((a?.payment || 0) / 100),
      ],
      [
        "room",
        t("Verified contribution limit", "Plafond de cotisation vérifié"),
        String((a?.room || 0) / 100),
      ],
      [
        "saved",
        t("Contributed", "Cotisations"),
        String((a?.contributed || 0) / 100),
      ],
    ];
    ask({
      title: account,
      fields,
      info: t(
        "Leave unrelated fields at zero. Imported statements adjust the opening balance.",
        "Laissez les champs sans objet à zéro. Les relevés modifient le solde initial.",
      ),
      submit: (v) => {
        if (
          a &&
          d.tx.some((x) => x.account === a.id) &&
          !!a.usd !== (v.usd === "USD")
        )
          throw Error();
        change({
          accounts: replace(latest.current.accounts, {
            id: a?.id || randomUUID(),
            name: required(v.name),
            kind: v.kind,
            balance: cents(v.amount) * (debt(v.kind) ? -1 : 1),
            usd: v.usd === "USD",
            apr: num(v.rate),
            payment: cents(v.pay),
            room: cents(v.room),
            contributed: cents(v.saved),
          }),
        });
      },
      actions:
        a && a.id !== "wallet" ? [[del, () => deleteManualAccount(a)]] : [],
    });
  }
  const accountRow = (a: Account) => {
    const value = balance(a, d.tx, today);
    const months =
      a.payment && value < 0 ? payoff(-value, a.apr || 0, a.payment) : 0;
    return (
      <Row
        key={a.id}
        name={a.name}
        value={money(value, a.usd)}
        icon="card-outline"
        note={[
          types[a.kind],
          a.bank === "archive"
            ? t("Last known balance", "Dernier solde connu")
            : a.bank
              ? "Plaid"
              : "",
          a.usd
            ? "USD " +
              ((d.fx || rate?.value)
                ? " ≈ " + money(Math.round(value * (d.fx || rate!.value))) + " · " + (d.fx?d.fxDate:rate!.date)
                : "")
            : "",
          months ? months + " " + t("months", "mois") : "",
          a.room
            ? t("Room ", "Droits ") +
              money(a.room - (a.contributed || 0), a.usd)
            : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        on={
          a.bank === "archive"
            ? ()=>deleteManualAccount(a)
            : a.bank
              ? undefined
              : () => editAccount(a)
        }
      />
    );
  };
  const expense = t("Expense", "Dépense"),
    income = t("Income", "Revenu"),
    connect = t("Link a bank", "Lier une banque");
  const bankInfo = t(
    "Read-only Canadian accounts via Plaid. Plaid may request credentials or redirect you to your bank. Check your bank agreement. Selected balances and transactions pass through the banking server and can be included in encrypted backups. Sandbox data is simulated.",
    "Comptes canadiens en lecture seule via Plaid. Plaid peut demander vos identifiants ou ouvrir le site bancaire. Vérifiez votre convention. Les données transitent par le serveur et peuvent figurer dans les sauvegardes chiffrées. Données simulées en mode test.",
  );
  async function link(l?: bank.Link) {
    const item = await bank.connect(fr, l);
    if (item) {
      change({ links: replace(latest.current.links, item) });
      await refresh();
    }
  }
  function linked(l: bank.Link) {
    const remove = async (purge: boolean) => {
      await bank.disconnect(l.id);
      const a = latest.current;
      const ids = a.accounts.filter((x) => x.bank === l.id).map((x) => x.id);
      change({
        links: a.links.filter((x) => x.id !== l.id),
        accounts: purge
          ? a.accounts.filter((x) => !ids.includes(x.id))
          : a.accounts.map((x) =>
              ids.includes(x.id) ? { ...x, bank: "archive" } : x,
            ),
        tx: purge ? a.tx.filter((x) => !ids.includes(x.account)) : a.tx,
      });
    };
    menu(
      l.name,
      [
        [t("Reconnect", "Reconnecter"), () => link(l)],
        [
          t("Disconnect and retain records", "Déconnecter et conserver"),
          () => remove(false),
        ],
        [
          t("Disconnect and erase", "Déconnecter et effacer"),
          () => confirm(del, () => remove(true).catch(fail)),
        ],
      ],
      bankInfo,
    );
  }
  function editTx(x: Tx) {
    const canDelete =
      !x.match && !d.accounts.find((a) => a.id === x.account)?.bank;
    ask({
      title: x.name,
      info:
        x.date +
        " · " +
        money(x.amount, !!d.accounts.find((a) => a.id === x.account)?.usd),
      fields: [
        [
          "category",
          category,
          x.category,
          x.match
            ? Object.fromEntries(
                Object.entries(cats).filter(([k]) => k !== "Transfer"),
              )
            : cats,
        ],
        ["rule", t("Remember this merchant", "Retenir ce marchand"), "no", yes],
      ],
      submit: (v) =>
        change({
          tx: latest.current.tx.map((a) =>
            a.id === x.id ? { ...a, category: v.category } : a,
          ),
          rules:
            v.rule === "yes"
              ? { ...d.rules, [x.name.toLowerCase()]: v.category }
              : d.rules,
        }),
      actions: x.match
        ? [
            [
              t("Undo match", "Annuler l’association"),
              () =>
                confirm(
                  t(
                    "Keep the transaction and undo this match?",
                    "Garder l’opération et annuler cette association ?",
                  ),
                  () => {
                    if (
                      latest.current.tx.some(
                        (a) => a.id === x.id && a.match === x.match,
                      )
                    )
                      change(undoMatch(latest.current, x.id));
                  },
                ),
            ],
          ]
        : canDelete
          ? [
              [
                del,
                () =>
                  confirm(del, () =>
                    change({
                      tx: latest.current.tx.filter((a) => a.id !== x.id),
                    }),
                  ),
              ],
            ]
          : [],
    });
  }
  const importFile = () => {
    const options = Object.keys(manual);
    if (!options.length) {
      Alert.alert(t("Create a manual account first", "Créez d’abord un compte manuel"));
      return;
    }
    const choose = (pdf: boolean) => ask({
      title: pdf ? t("Import PDF statement", "Importer un relevé PDF") : t("Import bank transactions", "Importer des opérations"),
      info: t(
        "Choose a matching account and transaction direction. The original file stays on this phone; BreadWinner reads it locally and removes its temporary copy. Set your manual account’s opening balance to the balance before the first imported transaction.",
        "Choisissez le compte et le sens des opérations. Le fichier reste sur ce téléphone et sa copie temporaire est supprimée. Utilisez le solde avant la première opération importée.",
      ) + (pdf ? "\n\n" + t("PDFs with selectable text only, Android 15+. Review every transaction against the statement. Complex or scanned PDFs may need CSV or manual entry.", "PDF avec texte sélectionnable, Android 15+. Vérifiez chaque opération avec le relevé.") : ""),
      fields: [
        ["account", account, options[0], manual],
        ["dateOrder", t("Numeric date format", "Format des dates"), "auto", {auto:"ISO / " + t("unambiguous", "non ambigu"),mdy:"MM/DD/YYYY",dmy:"DD/MM/YYYY"}],
        ["sign", t("Single amount direction", "Sens du montant"), "normal", {normal:t("Purchases are negative", "Dépenses négatives"),reverse:t("Purchases are positive", "Dépenses positives")}],
        ...(pdf ? [
          ["periodEnd",t("Statement closing date (YYYY-MM-DD; required if rows omit the year)", "Date de clôture (AAAA-MM-JJ si année absente)"),""],
          ["pdfLayout",t("PDF amount columns", "Colonnes de montants"),"single",{single:t("One amount", "Un montant"),balance:t("Amount then running balance", "Montant puis solde")}],
        ] as Field[] : []),
      ],
      label: t("Choose file", "Choisir le fichier"),
      submit: async (v) => {
        try {
          const file = await pickStatement();
          if (!file) return;
          if (file.pdf !== pdf) throw Error(t("Select the matching import file type.", "Choisissez le type de fichier correspondant."));
          const dest=latest.current.accounts.find(a=>a.id===v.account && !a.bank);
          if (!dest) throw Error(t("The selected manual account is unavailable.", "Compte manuel indisponible."));
          const settings: ImportOptions = {
            dateOrder: v.dateOrder as ImportOptions["dateOrder"],
            reverse:v.sign==="reverse",
            currency:dest.usd?"USD":"CAD",
            periodEnd:v.periodEnd || undefined,
            pdfBalanceColumn:v.pdfLayout==="balance",
          };
          const result=pdf ? pdfStatement(file.text, v.account, settings) : {rows:statement(file.text,v.account,settings),skipped:0};
          const existing=new Set(latest.current.tx.map(x=>x.id));
          const candidates=result.rows.filter(x=>!existing.has(x.id));
          const duplicates=result.rows.length-candidates.length;
          if(!candidates.length){
            Alert.alert(t("Nothing new to import", "Aucune nouvelle opération"),t("These transactions already exist in this account.", "Ces opérations existent déjà dans ce compte."));
            return;
          }
          const inflow=sum(candidates.filter(x=>x.amount>0).map(x=>x.amount));
          const outflow=sum(candidates.filter(x=>x.amount<0).map(x=>-x.amount));
          const dates=candidates.map(x=>x.date).sort();
          const totals=t("Account", "Compte")+": "+dest.name+" ("+(dest.usd?"USD":"CAD")+")\n"
            +dates[0]+" – "+dates[dates.length-1]+"\n"
            +t("New candidates", "Nouvelles opérations")+": "+candidates.length+" · "+t("Duplicates skipped", "Doublons ignorés")+": "+duplicates+"\n"
            +t("Money in", "Entrées")+": "+money(inflow,!!dest.usd)+"\n"
            +t("Money out", "Sorties")+": "+money(outflow,!!dest.usd)+"\n"
            +t("Net change", "Variation nette")+": "+money(inflow-outflow,!!dest.usd);
          const checkDuplicates = (selected: Tx[]) => {
            const review = importReview(latest.current.tx, [
              ...result.rows.filter((x) => existing.has(x.id)),
              ...selected,
            ]);
            const reviewPage = (start: number, approved: Tx[]) => {
              const page = review.possible.slice(start, start + 20);
              if (!page.length) {
                if (!approved.length) {
                  Alert.alert(
                    t("Nothing new to import", "Aucune nouvelle opération"),
                  );
                  return;
                }
                commit(approved);
                return;
              }
              ask({
                title: t("Possible duplicates", "Doublons possibles"),
                info:
                  t(
                    "Same account, date and amount as an existing transaction. Only add a row if it is a separate payment.",
                    "Même compte, date et montant. Ajoutez uniquement les paiements distincts.",
                  ) +
                  " · " +
                  (start + 1) +
                  "–" +
                  (start + page.length) +
                  " / " +
                  review.possible.length,
                fields: page.map((x, i): Field => [
                  "duplicate" + i,
                  x.date + " · " + x.name + " · " + money(x.amount, !!dest.usd),
                  "skip",
                  {
                    skip: t("Skip", "Ignorer"),
                    keep: t("Add separately", "Ajouter séparément"),
                  },
                ]),
                label:
                  start + page.length < review.possible.length
                    ? t("Next", "Suivant")
                    : t("Import selected", "Importer la sélection"),
                submit: (v) =>
                  reviewPage(start + page.length, [
                    ...approved,
                    ...page.filter((_, i) => v["duplicate" + i] === "keep"),
                  ]),
              });
            };
            reviewPage(0, review.fresh);
          };
          const commit = (selected: Tx[]) => {
            const current = latest.current;
            const a = current.accounts.find(x=>x.id===dest.id && !x.bank);
            if (!a || !!a.usd!==!!dest.usd) throw Error(t("Account changed during review", "Compte modifié pendant la vérification"));
            const ids=new Set(current.tx.map(x=>x.id));
            const fresh=selected.filter(x=>!ids.has(x.id));
            if (!fresh.length) return;
            change({tx:merge(current.tx,fresh,[],current.rules)});
            Alert.alert(t("Import complete", "Import terminé"),fresh.length+" "+t("transactions added. Check your account balance against the bank.", "opérations ajoutées. Vérifiez le solde avec la banque."));
          };
          if(pdf){
            // Rows extracted from heterogeneous layouts are unverified candidates.
            // Default to skipping every row; confirm each amount/direction explicitly.
            ask({
              title:t("Review PDF transactions", "Vérifier les opérations PDF"),
              info:totals+"\n"+t("Date-like lines not parsed", "Lignes datées non lues")+": "+result.skipped+"\n\n"+t("Compare with the original statement. Select only confirmed transactions. The totals above include all candidates, not your final selection. Previous/current balances and split debit/credit columns are not reliably inferred.", "Comparez avec le relevé. Sélectionnez uniquement les opérations confirmées. Les totaux concernent tous les candidats."),
              fields:candidates.map((x,i):Field=>["row"+i,x.date+" · "+x.name+" · "+money(x.amount,!!dest.usd),"skip",{skip:t("Skip", "Ignorer"),keep:t("Confirm", "Confirmer"),reverse:t("Reverse sign", "Inverser le signe")}]),
              label:t("Import confirmed rows", "Importer les opérations confirmées"),
              submit:(review)=>{
                const selected=candidates.flatMap((x,i)=>review["row"+i]==="keep"?[x]:review["row"+i]==="reverse"?[{...x,amount:-x.amount}]:[]);
                if(!selected.length){Alert.alert(t("No confirmed rows", "Aucune opération confirmée"));return;}
                const net=sum(selected.map(x=>x.amount));
                Alert.alert(t("Confirm PDF import", "Confirmer l’import PDF"),selected.length+" · "+t("Net change", "Variation nette")+" "+money(net,!!dest.usd),[
                  {text:t("Cancel","Annuler"),style:"cancel"},
                  {text:t("Import","Importer"),onPress:()=>checkDuplicates(selected)}
                ]);
              },
            });
          } else {
            const sample=candidates.slice(0,10).map(x=>x.date+" · "+x.name+" · "+money(x.amount,!!dest.usd)).join("\n");
            ask({
              title:t("Review transaction import", "Vérifier l’import"),
              info:totals+"\n\n"+sample+(candidates.length>10?"\n"+t("… and ", "… et ")+(candidates.length-10)+t(" more", " autres"):"")+"\n\n"+t("Check direction and totals before importing. You can review possible duplicates before saving.", "Vérifiez le sens et les totaux. Vérifiez les doublons possibles avant l’enregistrement."),
              fields:[],label:t("Import transactions", "Importer les opérations"),submit:()=>checkDuplicates(candidates),
            });
          }
        } catch (error) {
          const message=error instanceof Error ? error.message : "";
          // Known parser errors contain no account details or raw statement contents.
          Alert.alert(t("Could not import statement", "Import impossible"),message || t("Check the export format.", "Vérifiez le format."));
        }
      },
    });
    menu(t("Import from your bank", "Importer de votre banque"), [
      [t("Transaction export · CSV / OFX / QFX / QBO", "Opérations · CSV / OFX / QFX"),()=>choose(false)],
      [t("PDF statement · review required", "Relevé PDF · vérification requise"),()=>choose(true)],
    ],t("RBC, PC Financial, Capital One and compatible bank exports. No linked bank or Plaid credentials required.", "RBC, PC Finance, Capital One et autres exports compatibles. Aucune connexion bancaire ni clé Plaid requise."));
  };
  const eventDate = (ev: CalendarEvent, end = false) => {
    const raw = new Date(end ? ev.endDate : ev.startDate);
    return ev.allDay ? raw.toISOString().slice(0, 10) : iso(raw);
  };
  const onDate = (ev: CalendarEvent, x: string) =>
    eventDate(ev) <= x &&
    (ev.allDay ? eventDate(ev, true) > x : eventDate(ev, true) >= x);
  const chooseCal = async () => {
    if (!(await Calendar.requestPermissions()).granted) throw Error();
    const all = await Calendar.getAll();
    menu(
      t("Choose a calendar", "Choisir un calendrier"),
      [
        ...all.map(
          (a) =>
            [
              a.title + " · " + a.ownerAccount,
              () => change({ calendar: a.id }),
            ] as [string, () => void],
        ),
        [t("Disconnect", "Déconnecter"), () => change({ calendar: "" })],
      ],
      t(
        "Select the shared Google calendar synced on Android.",
        "Sélectionnez l’agenda Google partagé sur Android.",
      ),
    );
  };
  const addEvent = async () => {
    const cal = await Calendar.get(d.calendar);
    if (!cal.allowsModifications) throw Error();
    await cal.addEventWithForm({
      startDate: new Date(selected + "T09:00:00"),
      endDate: new Date(selected + "T10:00:00"),
    });
    tick(Date.now());
  };
  const eventRow = (ev: CalendarEvent) => (
    <Row
      key={ev.id + String(ev.startDate)}
      name={ev.title}
      icon="calendar-outline"
      note={[
        ev.allDay
          ? t("All day", "Journée")
          : statusDate(new Date(ev.startDate)),
        ev.location,
        people[d.owners[ev.id]],
      ]
        .filter(Boolean)
        .join(" · ")}
      on={() =>
        ask({
          title: ev.title,
          fields: [
            [
              "person",
              t("Family member", "Membre"),
              d.owners[ev.id] || "",
              people,
            ],
          ],
          submit: (v) => change({ owners: { ...d.owners, [ev.id]: v.person } }),
          actions: [
            [
              edit,
              async () => {
                await ev.editInCalendar();
                tick(Date.now());
              },
            ],
          ],
        })
      }
    />
  );
  const active = d.entries
    .filter((x) => !x.done)
    .sort((a, b) => a.date.localeCompare(b.date));
  const whereabouts = d.people.map((p, i) => {
    const manual = p.until > now && p.status;
    const planned =
      events.find(
        (ev) =>
          d.owners[ev.id] === p.id &&
          ev.location &&
          +new Date(ev.startDate) <= now &&
          +new Date(ev.endDate) > now,
      )?.location ||
      active.find(
        (e) =>
          e.type === "event" &&
          e.person === p.id &&
          e.date === today &&
          +new Date(today + "T" + e.time) <= now &&
          +new Date(today + "T" + e.end) > now,
      )?.place;
    return (
      <Pressable
        key={p.id}
        onPress={() => person(p)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 50,
        }}
      >
        <View
          style={{
            backgroundColor: palette[i % 4],
            borderRadius: 24,
            width: 42,
            height: 42,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <T bold color="white">
            {p.name[0].toUpperCase()}
          </T>
        </View>
        <View style={{ flex: 1 }}>
          <T bold>{p.name}</T>
          {note(
            manual
              ? manual + " · " + statusDate(new Date(p.until))
              : planned
                ? t("Planned · ", "Prévu · ") + planned
                : t("No location set", "Lieu inconnu"),
          )}
        </View>
        <Ionicons name="location-outline" size={20} color={c.accent} />
      </Pressable>
    );
  });
  const openEntry = (e: Entry) => {
      if(e.subscription){
        if(e.done)return subscription(e);
        const stopTracking=(state:"paused"|"cancelled")=>{
          change({entries:latest.current.entries.map(a=>a===e?{...e,done:true,subscription:{...e.subscription!,state}}:a)});
        };
        menu(e.name,[
          [t("Record payment","Enregistrer le paiement"),()=>transaction(false,e)],
          [edit,()=>subscription(e)],
          [t("Payment history","Historique des paiements"),()=>{
            const history=latest.current.tx.filter(x=>x.settlement?.id===e.id).sort((a,b)=>b.date.localeCompare(a.date));
            menu(e.name,history.map(x=>[x.date+" · "+money(-x.amount),()=>editTx(x)]),
              history.length?t("Matched payments","Paiements associés"):t("No matched payments yet.","Aucun paiement associé."));
          }],
          [t("Skip this renewal","Passer ce renouvellement"),()=>change({entries:replace(latest.current.entries,complete(e,today,d.people))})],
          [t("Pause tracking","Suspendre le suivi"),()=>stopTracking("paused")],
          [t("Mark cancelled","Marquer comme résilié"),()=>stopTracking("cancelled")]
        ],t("Tracking only. Cancel with the provider separately.","Suivi seulement. Résiliez auprès du fournisseur.")+" · "+money(e.amount)+" · "+pretty(e.date));
        return;
      }
      if (e.type === "item") {
        change({ entries: replace(d.entries, { ...e, done: !e.done }) });
        return;
      }
      if (e.type === "budget" || e.type === "goal") {
        entry(e.type, e);
        return;
      }
      const finish = () =>
        change({
          entries: d.entries.map((a) =>
            a.id === e.id ? complete(e, today, d.people) : a,
          ),
        });
      menu(e.name, [
        [
          e.type === "task"
            ? t("Done", "Terminé")
            : e.type === "pay"
              ? t("Received", "Reçu")
              : e.type === "event"
                ? t("Complete", "Terminer")
                : t("Paid", "Payée"),
          () =>
            e.type === "bill" || e.type === "pay"
              ? transaction(e.type === "pay", e)
              : finish(),
        ],
        [edit, () => entry(e.type, e)],
        [t("Skip", "Passer"), finish],
      ]);
  };
  const entryRow = (e: Entry) => {
    const action = () => openEntry(e);
    const text =
      e.type === "item"
        ? e.place
        : [pretty(e.date), e.time, people[e.person], e.place]
            .filter(Boolean)
            .join(" · ");
    return (
      <View key={e.id} style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Row
            name={e.type === "budget" ? cats[e.name] : e.name}
            note={text}
            icon={
              e.type === "item" || e.type === "task"
                ? e.done
                  ? "checkbox"
                  : "square-outline"
                : e.type === "event"
                  ? "time-outline"
                  : "wallet-outline"
            }
            value={e.amount ? money(e.amount) : ""}
            on={action}
          />
        </View>
        {e.type === "item" && <Btn name={edit} on={() => entry("item", e)} />}
      </View>
    );
  };
  const due = active.filter((e) =>
    ["bill", "pay", "task", "event"].includes(e.type),
  );
  const byType = (type: Entry["type"]) => active.filter((e) => e.type === type);
  const showProgress = (
    name: string,
    n: number,
    max: number,
    on?: () => void,
  ) => (
    <View key={name} style={{ gap: 5 }}>
      <Row name={name} value={money(n) + " / " + money(max)} on={on} />
      {!hidden&&<View style={{ height: 8, backgroundColor: c.tint, borderRadius: 5 }}>
        <View
          style={{
            width: (Math.max(0, Math.min(100, (n / Math.max(1,max)) * 100)) + "%") as `${number}%`,
            height: 8,
            borderRadius: 5,
            backgroundColor: n > max ? c.danger : c.accent,
          }}
        />
      </View>}
    </View>
  );
  const quick = () =>
    menu(t("Quick add", "Ajout rapide"), [
      [expense, () => transaction()],
      [income, () => transaction(true)],
      [t("Subscription","Abonnement"),()=>subscription()],
      ...[
        ...([
          "bill",
          "pay",
          "task",
          "event",
          "item",
          "budget",
          "goal",
        ] as const),
      ].map((k) => [label[k], () => entry(k)] as [string, () => void]),
      [account, () => editAccount()],
    ]);
  const settings = () =>
    ask({
      title: t("Settings", "Réglages"),
      fields: [
        [
          "lang",
          "Language · Langue",
          fr ? "fr" : "en",
          { en: "English", fr: "Français" },
        ],
        [
          "province",
          t("Province or territory", "Province ou territoire"),
          d.province,
          keys(Object.keys(rates)),
        ],
        [
          "theme",
          t("Appearance", "Apparence"),
          d.theme,
          {
            auto: "Auto",
            light: t("Light", "Clair"),
            dark: t("Dark", "Sombre"),
          },
        ],
        ["lock", t("Device lock", "Verrouillage"), d.lock ? "yes" : "no", yes],
        [
          "notify",
          t("9 am agenda reminder", "Rappel à 9 h"),
          d.notify ? "yes" : "no",
          yes,
        ],
        [
          "rate",
          t("CAD per USD · 0 for Bank of Canada","CAD par USD · 0 pour la Banque du Canada"),
          String(d.fx),
        ],
      ],
      submit: async (v) => {
        if (
          (v.lock === "yes") !== d.lock &&
          !(await authenticateAsync()).success
        )
          throw Error();
        if (v.notify === "yes" && !(await requestPermissionsAsync()).granted)
          throw Error();
        change({
          fr: v.lang === "fr",
          theme: v.theme,
          province: v.province as Data["province"],
          notify: v.notify === "yes",
          lock: v.lock === "yes",
          fx: num(v.rate),
          fxDate: num(v.rate) === d.fx ? d.fxDate : today,
        });
      },
      actions: [
        [t("Save to family vault", "Sauvegarder dans le coffre familial"), () => vault(false)],
        [t("Load family vault", "Charger le coffre familial"), () => vault(true)],
        [t("Sign out", "Déconnexion")+" · "+family.email, family.signOut],
        [t("Encrypted backup", "Sauvegarde chiffrée"), () => archive(false)],
        [t("Restore backup", "Restaurer"), () => archive(true)],
      ],
    });
  function vault(read:boolean) {
    ask({
      title:read?t("Load family vault","Charger le coffre familial"):t("Save to family vault","Sauvegarder dans le coffre familial"),
      info:read?t("Replaces this phone’s plan. Back up local edits first and disconnect banks. Use your family vault passphrase.","Remplace le plan local. Sauvegardez et déconnectez les banques avant de charger. Entrez la phrase du coffre."):
        t("Share an encrypted copy of this plan with your family login. This replaces the previous copy. Bank links and calendars stay local. Save the same separate 12+ character passphrase for both phones. It cannot be recovered.","Partagez une copie chiffrée qui remplace la précédente. Liens bancaires et calendrier exclus. Gardez la même phrase secrète distincte de 12 caractères ou plus. Elle est irrécupérable."),
      fields:read?[["secret",t("Vault passphrase","Phrase secrète du coffre")]]:[["secret",t("Vault passphrase","Phrase secrète du coffre")],["secretRepeat",t("Repeat passphrase","Répétez la phrase secrète")]],
      submit:async v=>{
        if(!read){
          if(v.secret!==v.secretRepeat||v.secret.length<12)throw Error();
          const ok=await family.upload(latest.current,v.secret);
          Alert.alert(ok?t("Family copy saved","Copie enregistrée"):t("Another device saved a newer copy","Copie plus récente disponible"),
            ok?t("Load it on your other phone from Settings.","Chargez-la dans les réglages de l’autre appareil."):t("Back up this phone before loading the family copy. Nothing was overwritten.","Sauvegardez cet appareil avant de charger la copie. Aucun changement."));
          return;
        }
        if(latest.current.links.length)throw Error();
        const copy=await family.download(v.secret,latest.current.lock);
        if(copy.data.lock&&!(await authenticateAsync()).success)return;
        confirm(t("Replace this phone’s plan?","Remplacer le plan local ?"),()=>{
          if(latest.current.links.length)return;
          const data={...copy.data,lock:copy.data.lock||latest.current.lock};
          latest.current=data; set(data);jump(0);
          void save(data,family.owner).then(copy.accept).catch(fail);
        });
      }
    })
  }
  function archive(read: boolean) {
    ask({
      title: read
        ? t("Replace local data", "Remplacer les données")
        : t("Export", "Exporter"),
      info: t(
        "Use 12+ characters. Disconnect banks before restoring. Links are excluded. Device lock stays on if enabled on either device.",
        "Utilisez au moins 12 caractères. Déconnectez les banques avant de restaurer. Liens exclus. Le verrouillage reste actif s’il est activé sur un des appareils.",
      ),
      fields: [["secret", t("Passphrase", "Phrase secrète")]],
      submit: async (v) => {
        if (!read) return backup(d, v.secret);
        if (d.links.length) throw Error();
        const copy = await restore(v.secret, latest.current.lock);
        if (
          copy?.lock &&
          !(
            await authenticateAsync({
              promptMessage: t(
                "Verify device lock before restoring",
                "Vérifier le verrouillage avant de restaurer",
              ),
            })
          ).success
        )
          return;
        if (copy)
          confirm(t("Replace everything?", "Tout remplacer ?"), () => {
            if (!latest.current.links.length) {
              change({ ...copy, lock: copy.lock || latest.current.lock });
              jump(0);
            }
          });
      },
    });
  }
  const calTitle = t("Shared calendar", "Agenda partagé");
  const showActivity = (range?:DateRange,kind:"all"|"in"|"out"="all",categoryId="") => {
    setActivityRange(range);setActivityKind(kind);setActivityCategory(categoryId);setActivityAccount("");setActivityQuery("");more(25);jump(1,2);
  };
  const onFlow = (flow:PlannedFlow)=>{select(flow.date);jump(2)};
  const financeDashboard = (compact=false) => (
    <FinanceDashboard data={d} today={today} benefits={benefits} hidden={hidden} onHide={()=>hide(!hidden)}
      money={money} fr={fr} categories={cats} compact={compact} period={financialPeriod} offset={financialOffset}
      onPeriod={(p)=>{setFinancialPeriod(p);setFinancialOffset(0)}} onOffset={setFinancialOffset}
      onActivity={showActivity} onAccounts={()=>jump(1,1)} onOverview={()=>jump(1,0)} onPlan={()=>jump(1,3)} onFlow={onFlow}
      onExpense={()=>transaction()} onIncome={()=>transaction(true)} onImport={importFile} onBill={()=>entry("bill")}/>
  );
  const familyAgenda = (
    <FamilyAgenda data={d} today={today} fr={fr} money={money} onEntry={openEntry}
      onDay={(x)=>{select(x);jump(2)}} onCalendar={()=>jump(2)}
      onAddTask={()=>entry("task")} onAddEvent={()=>entry("event")}/>
  );
  const bankCard = (
    <Card>
      {title(t("Canadian banking", "Banques canadiennes"))}
      {d.links.map((l) => (
        <Row
          key={l.id}
          icon="business-outline"
          name={l.name}
          note={
            l.error
              ? t(
                  "Sync failed · Retry or reconnect",
                  "Échec · Réessayez ou reconnectez",
                )
              : l.updated
                ? new Date(l.updated).toLocaleString(locale)
                : t("Waiting", "En attente")
          }
          on={bank.configured?() => linked(l):undefined}
        />
      ))}
      {bank.configured ? (
        <Wrap>
          <Btn
            primary
            name={connect}
            on={() =>
              menu(
                connect,
                [
                  [
                    t("Continue to Plaid", "Continuer vers Plaid"),
                    () => link(),
                  ],
                  [
                    t("Activate this phone", "Activer ce téléphone"),
                    () =>
                      ask({
                        title: connect,
                        fields: [
                          [
                            "secret",
                            t("Server activation code", "Code du serveur"),
                          ],
                        ],
                        submit: (v) => bank.activate(v.secret),
                      }),
                  ],
                ],
                bankInfo,
              )
            }
          />
          {!!d.links.length &&
            (busy ? (
              <ActivityIndicator />
            ) : (
              <Btn name={t("Sync", "Actualiser")} on={() => void refresh()} />
            ))}
        </Wrap>
      ) : (
        note(
          t(
            "Bank linking is paused. Import a statement or add a manual account.",
            "Connexion bancaire suspendue. Importez un relevé ou ajoutez un compte.",
          ),
        )
      )}
      <Btn primary name={t("Import transactions or statement", "Importer opérations ou relevé")} on={importFile} />
    </Card>
  );
  const benefitRows = (x: string) =>
    Object.entries(benefits)
      .filter(([k, days]) => k in d.benefits && days.includes(x))
      .map(([k]) => {
        const paid = d.tx.some((a) => a.match === k + x && posted(a,today) && a.amount===d.benefits[k]);
        return (
          <Row
            key={k + x}
            name={k}
            note={paid ? t("Received", "Reçu") : t("Expected", "Prévu")}
            value={money(d.benefits[k])}
            on={
              paid
                ? undefined
                : () =>
                    transaction(true, {
                      type:"pay",
                      name: k,
                      date: x,
                      id: k,
                      amount: d.benefits[k],
                    } as Entry)
            }
          />
        );
      });
  const dayList = (x: string) => {
    const holiday = (holidays[d.province] as Record<string, string[]>)[x];
    const rows = [
      ...events.filter((ev) => onDate(ev, x)).map(eventRow),
      ...due
        .filter((e) => dates(e, x).includes(x))
        .map((e) =>
          e.date === x ? (
            entryRow(e)
          ) : (
            <Row
              key={e.id}
              name={e.name}
              note={label[e.type]}
              value={e.amount ? money(e.amount) : ""}
            />
          ),
        ),
      ...benefitRows(x),
    ];
    return (
      <Card>
        {title(pretty(x))}
        {holiday && (
          <T color={c.accent} bold>
            {holiday[fr ? 1 : 0] || holiday[0]}
          </T>
        )}
        {rows.length ? rows : note(t("Nothing scheduled", "Rien de prévu"))}
      </Card>
    );
  };
  const month = selected.slice(0, 7),
    first = day(month + "-01"),
    count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const changeMonth = (inc: number) =>
    select(iso(new Date(first.getFullYear(), first.getMonth() + inc, 1)));
  const calendar = tab === 2 && (
    <>
      <Card>
        <Row
          name={calTitle}
          icon="calendar-outline"
          note={
            calError
              ? t("Check permission", "Vérifiez les autorisations")
              : d.calendar
                ? t("Android · Change calendar", "Android · Changer")
                : t(
                    "Select your Google calendar",
                    "Choisir votre agenda Google",
                  )
          }
          on={() => chooseCal().catch(fail)}
        />
        <Wrap>
          {d.calendar && (
            <Btn
              name={t("Google event", "Événement Google")}
              primary
              on={() => addEvent().catch(fail)}
            />
          )}
          <Btn name={label.event} on={() => entry("event")} />
        </Wrap>
      </Card>
      <Card>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Btn name="‹" on={() => changeMonth(-1)} />
          <T bold>
            {first.toLocaleDateString(locale, {
              month: "long",
              year: "numeric",
            })}
          </T>
          <Btn name="›" on={() => changeMonth(1)} />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {(fr ? "DLMMJVS" : "SMTWTFS").split("").map((v, i) => (
            <View key={i} style={{ width: "14.28%" }}>
              <T center color={c.muted}>
                {v}
              </T>
            </View>
          ))}
          {Array.from({ length: count + first.getDay() }, (_, i) => {
            const n = i - first.getDay() + 1,
              x = month + "-" + String(n).padStart(2, "0");
            if (n < 1) return <View key={i} style={{ width: "14.28%" }} />;
            const dot =
              events.some((a) => onDate(a, x)) ||
              due.some((a) => dates(a, x).includes(x)) ||
              x in holidays[d.province] ||
              benefitRows(x).length > 0;
            return (
              <Pressable
                key={i}
                onPress={() => select(x)}
                style={{
                  width: "14.28%",
                  height: 45,
                  justifyContent: "center",
                  alignItems: "center",
                  backgroundColor:
                    selected === x
                      ? c.accent
                      : today === x
                        ? c.tint
                        : undefined,
                  borderRadius: 16,
                }}
              >
                <T bold={x === today} color={selected === x ? c.bg : c.ink}>
                  {n}
                </T>
                {dot && (
                  <View
                    style={{
                      position: "absolute",
                      bottom: 4,
                      width: 5,
                      height: 5,
                      borderRadius: 4,
                      backgroundColor: selected === x ? c.bg : c.accent,
                    }}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
        <Btn name={t("Today", "Aujourd’hui")} on={() => select(today)} />
      </Card>
      {dayList(selected)}
    </>
  );
  const services = t("Canadian tools", "Outils canadiens");
  const connection=network==="online"?t("Online","En ligne"):network==="checking"?t("Checking…","Vérification…"):network==="partial"?t("Partial update","Mise à jour partielle"):t("Offline","Hors ligne")
  const tools = (
    <>
      <Card>
        {title(services)}
        <Row name={t("BreadWinner updates","Mises à jour BreadWinner")} icon={network==="offline"?"cloud-offline-outline":"cloud-outline"} value={connection}
          note={d.reference?t("Last update · ","Dernière mise à jour · ")+new Date(d.reference.checked).toLocaleString(locale):t("Using built-in dates","Dates intégrées")}/>
        {rate&&<Row name="USD → CAD" value={rate.value.toLocaleString(locale,{minimumFractionDigits:4})} note={t("Bank of Canada","Banque du Canada")+" · "+rate.date} on={()=>void Linking.openURL("https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/")}/>}
        {note(t("Downloads public rates and benefit dates only. The family vault is a separate opt-in.","Seuls les taux et les dates de versement sont téléchargés. Le coffre familial est facultatif."))}
        {network==="checking"?<ActivityIndicator/>:<Btn name={t("Refresh now","Actualiser")} on={()=>void updateReference()}/>}
        <Row
          name={t("Sales tax estimate", "Estimation des taxes")}
          value={d.province + " · " + rates[d.province] + "%"}
          on={() =>
            ask({
              title: t("Fully taxable purchase", "Achat taxable"),
              fields: [["amount", amount]],
              submit: (v) => {
                const base = cents(v.amount),
                  tax = Math.round((base * rates[d.province]) / 100);
                Alert.alert(
                  money(base + tax),
                  t("Tax ", "Taxes ") + money(tax),
                );
              },
            })
          }
        />
        <Row
          name={t("Mortgage calculator", "Calcul hypothécaire")}
          on={() =>
            ask({
              title: types.Mortgage,
              fields: [
                ["amount", amount],
                ["rate", t("Annual rate %", "Taux annuel %"), "5"],
                ["years", t("Years", "Années"), "25"],
              ],
              submit: (v) => {
                if (!num(v.years)) throw Error();
                const payment = mortgage(
                  cents(v.amount),
                  num(v.rate),
                  num(v.years),
                );
                Alert.alert(
                  money(payment) + " / " + t("month", "mois"),
                  t("Accelerated biweekly ", "Aux deux semaines accéléré ") +
                    money(Math.round(payment / 2)),
                );
              },
            })
          }
        />
        <Row
          name={t("Tax year", "Année fiscale") + " " + today.slice(0, 4)}
          note={expense + " · CAD"}
          value={money(m.spend(today.slice(0, 4)))}
        />
        <Row
          name={income + " · CAD"}
          value={money(
            sum(
              m.ledger
                .filter(
                  (x) => x.date.startsWith(today.slice(0, 4)) && x.amount > 0,
                )
                .map((x) => x.amount),
            ),
          )}
        />
      </Card>
      <Card>
        {title(t("Benefit dates", "Dates de versement"))}
        {note(
          t(
            "Optional · Published payment dates. Enter your own expected amount.",
            "Facultatif · Dates publiées. Inscrivez le montant prévu.",
          ),
        )}
        {Object.entries(benefits).map(([k, ds]) => (
          <Row
            key={k}
            name={k}
            note={ds.find((x) => x >= today) || "—"}
            value={k in d.benefits ? money(d.benefits[k]) : add}
            on={() =>
              ask({
                title: k,
                fields: [
                  ["amount", amount, String((d.benefits[k] || 0) / 100)],
                ],
                submit: (v) =>
                  change({ benefits: { ...d.benefits, [k]: cents(v.amount) } }),
                actions: [
                  [
                    del,
                    () => {
                      const next = { ...d.benefits };
                      delete next[k];
                      change({ benefits: next });
                    },
                  ],
                ],
              })
            }
          />
        ))}
        <Btn
          name="Canada.ca ↗"
          on={() =>
            void Linking.openURL(
              "https://www.canada.ca/en/services/benefits/calendar.html",
            )
          }
        />
      </Card>
    </>
  );
  const remaining = t("Remaining", "Reste"),
    budget = byType("budget").find((e) => e.name === "Groceries");
  const shopping = d.entries.filter((e) => e.type === "item");
  const shoppingTotal = sum(shopping.map((e) => e.amount));
  const members = (
    <Card>
      {title(t("Whereabouts", "Où est chacun ?"))}
      {whereabouts}
      {!d.people.length &&
        note(
          t(
            "Add your names to share the day.",
            "Ajoutez vos noms pour organiser la journée.",
          ),
        )}
      <Btn
        name={t("Add family member", "Ajouter un membre")}
        on={() => person()}
      />
    </Card>
  );
  const pair = possibleTransfer(d.tx, d.accounts);
  const suggest = subscriptions(d, today);
  const suspect = d.tx.find((x) => {
    if (!x.match || x.settlement) return false;
    const e = d.entries.find((a) => a.id === x.match!.slice(0, -10));
    return (
      e &&
      (e.type === "pay" || e.type === "bill") &&
      x.amount !== (e.type === "pay" ? e.amount : -e.amount)
    );
  });
  const unmatchedWarning = suspect && (
    <Card>
      {title(t("Review a past match", "Vérifier une association passée"))}
      {note(
        t(
          "This transaction differs from the current scheduled amount. Open it to undo an incorrect match.",
          "Le montant diffère du montant prévu actuel. Ouvrez l’opération pour annuler une erreur.",
        ),
      )}
      <Row
        name={suspect.name}
        note={suspect.date}
        value={money(suspect.amount)}
        on={() => editTx(suspect)}
      />
    </Card>
  );
  const suggestions = (suggest.length > 0 && (
        <Card>
          {title(t("Possible subscriptions", "Abonnements possibles"))}
          {suggest.map((x) => (
            <Row
              key={x.id}
              icon="repeat"
              name={x.name}
              value={money(-x.amount)}
              note={next(x.date, "monthly")}
              on={()=>subscription(undefined,x)}
            />
          ))}
        </Card>
      ));
  const review = (
    <>
      {unmatchedWarning}
      {pair && (
        <Card>
          {title(t("Possible transfer", "Virement possible"))}
          {note(pair.map((x) => x.name + " · " + x.date).join(" → "))}
          <Btn
            name={
              t("Mark both as transfers", "Marquer comme virements") +
              " · " +
              money(-pair[0].amount)
            }
            on={() =>
              change({
                tx: latest.current.tx.map((x) =>
                  pair.includes(x) ? { ...x, category: "Transfer" } : x,
                ),
              })
            }
          />
        </Card>
      )}
      {suggestions}
    </>
  );
  const sections = [
    t("Overview", "Aperçu"),
    t("Accounts", "Comptes"),
    t("Activity", "Opérations"),
    t("Plan", "Plan"),
    "Canada",
    cats.Subscriptions,
  ];
  const activityRows = tab===1&&section===2 ? d.tx.filter(x=>{
    if(activityRange&&!includesDate(activityRange,x.date))return false;
    if(activityCategory&&(x.category||"Other")!==activityCategory)return false;
    if(activityAccount&&x.account!==activityAccount)return false;
    if(activityKind==="transfer"&&x.category!=="Transfer")return false;
    if(activityKind==="pending"&&!x.pending)return false;
    if(activityKind==="in"&&(x.amount<=0||x.category==="Transfer"||!posted(x,today)))return false;
    if(activityKind==="out"&&(x.amount>=0||x.category==="Transfer"||!posted(x,today)))return false;
    const query=activityQuery.trim().toLowerCase();
    return !query||[x.name,x.date,cats[x.category]||x.category,d.accounts.find(a=>a.id===x.account)?.name||""].join(" ").toLowerCase().includes(query);
  }).sort((a,b)=>b.date.localeCompare(a.date)) : [];
  const activityCad=new Set(d.accounts.filter(a=>!a.usd).map(a=>a.id));
  const activityNet=sum(activityRows.filter(x=>posted(x,today)&&x.category!=="Transfer"&&activityCad.has(x.account)).map(x=>x.amount));
  const clearActivity=()=>{setActivityRange(undefined);setActivityCategory("");setActivityAccount("");setActivityQuery("");setActivityKind("all");more(25)};
  const activityOptions: [typeof activityKind,string][] = [["all",t("All","Toutes")],["in",income],["out",expense],["transfer",t("Transfers","Virements")],["pending",t("Pending","En attente")]];
  const pace=budgetPace(financialPlan,today);
  const finance = tab === 1 && (
    <>
      <Wrap>
        {sections.map((x, i) => (
          <Btn key={x} name={x} primary={section === i} on={() => show(i)} />
        ))}
      </Wrap>
      {section === 0 ? (
        <>
          {financeDashboard()}
          <Card>
            <Row name={cats.Subscriptions} icon="repeat-outline" on={()=>jump(1,5)}
              note={byType("bill").find(e=>e.subscription)?.name || t("Track renewals and trials","Suivre les renouvellements et essais")}
              value={money(sum(financialPlan.flows.filter(f=>f.entry?.subscription).map(f=>f.amount)))}/>
            {note(t("Unpaid renewals in this period, included in bills.","Renouvellements impayés de la période, inclus dans les factures."))}
          </Card>
          <Card>
            {title(t("Savings goals","Objectifs d’épargne"))}
            {byType("goal").slice(0,4).map(e=>showProgress(e.name,e.saved,e.amount,()=>entry("goal",e)))}
            {!byType("goal").length&&note(t("Plan an emergency fund, a family trip or a major purchase.","Prévoyez un fonds d’urgence, un voyage ou un achat important."))}
            <Btn name={t("New savings goal","Nouvel objectif")} on={()=>entry("goal")}/>
            {byType("goal").length>4&&<Btn name={t("All goals","Tous les objectifs")} on={()=>jump(1,3)}/>}
          </Card>
          <Card>
            {title(t("Net worth","Valeur nette"))}
            <Row name={t("Current net worth · CAD","Valeur nette actuelle · CAD")} value={money(m.net)} icon="pie-chart-outline" on={()=>jump(1,1)}/>
            <Row name={t("Manage accounts","Gérer les comptes")} note={d.accounts.length+" "+t("accounts","comptes")} on={()=>jump(1,1)}/>
          </Card>
        </>
      ) : section === 1 ? (
        <>
          {bankCard}
          <Card>
            {title(sections[1])}
            {d.accounts.map(accountRow)}
            <Btn
              primary
              name={add + " · " + account}
              on={() => editAccount()}
            />
          </Card>
        </>
      ) : section === 2 ? (
        <>
          <Card>
            <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
              {title(t("Transaction activity","Opérations"))}
              <Pressable accessibilityRole="button" onPress={clearActivity}><T color={c.accent} bold size={13}>{t("Clear","Effacer")}</T></Pressable>
            </View>
            <View style={{flexDirection:"row",alignItems:"center",gap:8,borderRadius:14,paddingHorizontal:12,borderWidth:1,borderColor:c.line,backgroundColor:c.bg}}>
              <Ionicons name="search-outline" color={c.muted} size={21}/>
              <TextInput value={activityQuery} onChangeText={x=>{setActivityQuery(x);more(25)}} placeholder={t("Search merchants, dates or accounts","Chercher un marchand, date ou compte")} placeholderTextColor={c.muted} accessibilityLabel={t("Search transactions","Rechercher des opérations")} style={{flex:1,color:c.ink,fontSize:15,minHeight:47}} autoCorrect={false}/>
              {!!activityQuery&&<Pressable accessibilityRole="button" accessibilityLabel={t("Clear search","Effacer recherche")} onPress={()=>setActivityQuery("")}><Ionicons name="close-circle" color={c.muted} size={21}/></Pressable>}
            </View>
            <Wrap>{activityOptions.map(([key,label])=><Btn key={key} name={label} primary={activityKind===key} on={()=>{setActivityKind(key);more(25)}}/>)}</Wrap>
            <Wrap>
              <Btn name={activityRange?activityRange.start+" – "+activityRange.end:t("All dates","Toutes dates")} on={()=>{setActivityRange(activityRange?undefined:financialRange);more(25)}}/>
              <Btn name={activityAccount?d.accounts.find(x=>x.id===activityAccount)?.name||account:t("All accounts","Tous les comptes")} on={()=>menu(t("Filter by account","Filtrer par compte"),[[t("All accounts","Tous les comptes"),()=>{setActivityAccount("");more(25)}],...d.accounts.map(x=>[x.name,()=>{setActivityAccount(x.id);more(25)}] as [string,()=>void])])}/>
              <Btn name={activityCategory?cats[activityCategory]||activityCategory:t("Categories","Catégories")} on={()=>menu(t("Filter by category","Filtrer par catégorie"),[[t("All categories","Toutes catégories"),()=>{setActivityCategory("");more(25)}],...Object.entries(cats).map(([key,value])=>[value,()=>{setActivityCategory(key);more(25)}] as [string,()=>void])])}/>
            </Wrap>
            <View style={{backgroundColor:c.tint,borderRadius:15,padding:12,flexDirection:"row",alignItems:"center",gap:10}}>
              <View style={{flex:1,gap:4}}><T size={12} color={c.muted}>{t("Results","Résultats")}</T><T size={23} bold>{activityRows.length}</T></View>
              <View style={{flex:1,gap:4}}><T size={12} color={c.muted}>{t("Posted net · CAD","Net comptabilisé · CAD")}</T><T size={19} bold color={activityNet<0?c.danger:c.accent}>{money(activityNet)}</T></View>
            </View>
            <Wrap><Btn name={expense} on={()=>transaction()}/><Btn name={income} on={()=>transaction(true)}/><Btn name={t("Import","Importer")} on={importFile}/></Wrap>
          </Card>
          {review}
          <Card>
            {activityRows.length?activityRows.slice(0,limit).map(x=>(
              <Row key={x.id} icon={x.category==="Transfer"?"swap-horizontal-outline":x.amount>0?"arrow-down-circle-outline":"arrow-up-circle-outline"} name={x.name}
                note={x.date+" · "+(cats[x.category]||x.category||t("Other","Autre"))+" · "+(d.accounts.find(a=>a.id===x.account)?.name||account)+(x.pending?" · "+t("Pending","En attente"):x.date>today?" · "+t("Future","À venir"):x.match?" · "+t("Matched","Associée"):"")}
                value={money(x.amount,!!d.accounts.find(a=>a.id===x.account)?.usd)} color={x.amount<0?c.danger:c.accent} on={()=>editTx(x)}/>
            )):note(t("No transactions match these filters.","Aucune opération ne correspond aux filtres."))}
            {limit<activityRows.length&&<Btn name={t("Show more transactions","Voir plus d’opérations")} on={()=>more(limit+25)}/>}
          </Card>
        </>
      ) : section===5 ? (
        <>
          <Subscriptions d={d} today={today} open={openEntry} add={()=>subscription()} money={money} pretty={pretty} settings={settings}/>
          {suggestions}
        </>
      ) : section === 3 ? (
        <>
          <Card>
            {title(t("Bills & income", "Factures et revenus"))}
            <Wrap>
              <Btn name={label.bill} on={() => entry("bill")} />
              <Btn name={label.pay} on={() => entry("pay")} />
            </Wrap>
            {due
              .filter((e) => e.type === "bill" || e.type === "pay")
              .map(entryRow)}
          </Card>
          <Card>
            {title(label.budget)}
            <Row name={t("Selected financial period","Période financière sélectionnée")} note={financialRange.start+" – "+financialRange.end} on={()=>jump(1,0)}/>
            {note(t("Monthly limits adjust to this period. Remaining amounts include pending debits and scheduled subscriptions in open periods.","Limites mensuelles au prorata. Le solde inclut les débits en attente et les abonnements prévus pour les périodes ouvertes."))}
            {!!pace.groups.length&&<>
              <Row name={t("Across budget limits","Solde des budgets")} value={money(pace.left)} color={pace.left<0?c.danger:c.accent}/>
              <Row name={t("Spent outside limits","Dépenses hors budgets")} value={money(pace.uncapped)}/>
            </>}
            {pace.groups.map(g=><View key={g.category} style={{gap:3}}>
              {showProgress(cats[g.category]||g.category,g.amount,g.target||0,()=>entry("budget",byType("budget").find(e=>e.name===g.category)))}
              {!hidden&&<T size={13} color={g.left<0?c.danger:c.muted}>{g.left<0?money(-g.left)+t(" over limit"," de dépassement"):money(g.left)+t(" left"," restant")+(pace.days?" · "+money(g.perDay)+t(" / day"," / jour"):"")}</T>}
            </View>)}
            <Btn name={add} on={() => entry("budget")} />
          </Card>
          <Card>
            {title(label.goal)}
            {byType("goal").map((e) =>
              showProgress(e.name, e.saved, e.amount, () => entry("goal", e)),
            )}
            <Btn name={add} on={() => entry("goal")} />
          </Card>
        </>
      ) : (
        tools
      )}
    </>
  );
  const home = tab === 0 && (
    <>
      {unmatchedWarning}
      {financeDashboard(true)}
      {!d.people.length&&<Card>
        {title(t("Set up your household","Configurer votre foyer"))}
        {note(t("Add family members to assign chores, activities and bills.","Ajoutez les membres pour attribuer tâches, activités et factures."))}
        <View style={{flexDirection:"row",gap:8}}><View style={{flex:1}}><Btn primary name={t("Add a person","Ajouter un membre")} on={()=>person()}/></View><View style={{flex:1}}><Btn name={t("Add account","Ajouter compte")} on={()=>editAccount()}/></View></View>
      </Card>}
      {familyAgenda}
      {!!d.people.length&&members}
      {(events.some(ev=>onDate(ev,today))||today in holidays[d.province])&&dayList(today)}
    </>
  );
  const household = tab === 3 && (
    <>
      {members}
      {familyAgenda}
      {d.people.length>0&&<Card>
        {title(t("Responsibilities","Responsabilités"))}
        {d.people.map(p=><Row key={p.id} name={p.name} icon="person-circle-outline" note={t("Assigned open chores","Tâches assignées")} value={String(byType("task").filter(x=>x.person===p.id).length)} on={()=>person(p)}/>)}
      </Card>}
    </>
  );
  const checkedItems=shopping.filter(x=>x.done), checkedTotal=sum(checkedItems.map(x=>x.amount));
  const groceries = tab === 4 && (
    <View style={{gap:14}}>
      <View style={{backgroundColor:"#112F40",padding:21,borderRadius:25,gap:14}}>
        <T color="#ECC98D" size={15} bold>{t("Shopping list","Liste d’achats")}</T>
        <T color="#FFF9EE" size={34} bold>{money(shoppingTotal)}</T>
        <T color="#BECCD4" size={13}>{checkedItems.length} / {shopping.length} {t("items checked","articles cochés")} · {money(checkedTotal)} {t("selected","sélectionnés")}</T>
        <View style={{height:8,backgroundColor:"#355466",borderRadius:6,overflow:"hidden"}}><View style={{height:8,borderRadius:6,width:(100*checkedItems.length/Math.max(1,shopping.length)+"%") as `${number}%`,backgroundColor:"#8CE0BE"}}/></View>
        {!!budget&&<T color="#FFF9EE">{t("Monthly grocery budget remaining","Budget épicerie mensuel restant")} · {money(budget.amount-m.spend(m.month,"Groceries"))}</T>}
      </View>
      <Card>
        <Wrap>{(["all","open","done"] as const).map(f=><Btn key={f} primary={shoppingFilter===f} name={f==="all"?t("All items","Tous les articles"):f==="open"?t("To buy","À acheter"):t("Checked","Cochés")} on={()=>setShoppingFilter(f)}/>)}</Wrap>
        <Btn primary name={t("Add shopping item","Ajouter un article")} on={()=>entry("item")}/>
        {shopping.filter(x=>shoppingFilter==="all"||(shoppingFilter==="done"?x.done:!x.done)).map(entryRow)}
        {!shopping.length&&note(t("Create your household shopping list.","Créez votre liste d’achats familiale."))}
        {checkedItems.length>0&&<Btn primary name={t("Checkout selected","Payer articles cochés")+" · "+money(checkedTotal)} on={()=>transaction(false,undefined,true)}/>}
      </Card>
    </View>
  );
  return (
    <SafeAreaProvider>
      <Theme.Provider value={c}>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
          <StatusBar style={c === dark ? "light" : "dark"} />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 20,
              paddingVertical: 12,
              gap: 15,
            }}
          >
            <View style={{ flex: 1 }}>
              <T bold color={c.accent} size={13}>
                ISABEL / {d.province}
              </T>
              <T size={30} bold>
                {tabs[tab]}
              </T>
              {tab===0&&<Pressable accessibilityRole="button" hitSlop={6} onPress={()=>jump(1,4)}><T size={13} color={c.muted}>{pretty(today)+" · "+connection+" ›"}</T></Pressable>}
            </View>
            <Pressable
              accessibilityLabel={t("Settings", "Réglages")}
              hitSlop={9}
              onPress={settings}
            >
              <Ionicons name="settings-outline" color={c.ink} size={25} />
            </Pressable>
            <Pressable
              accessibilityLabel={add}
              onPress={quick}
              style={{
                padding: 10,
                backgroundColor: "#ECC98D",
                borderRadius: 17,
              }}
            >
              <Ionicons name="add" size={26} color="#112F40" />
            </Pressable>
          </View>
          <ScrollView
            ref={ref}
            contentContainerStyle={{
              padding: 16,
              paddingTop: 4,
              gap: 15,
              paddingBottom: 34,
            }}
          >
            {d.links.some((l) => l.name.startsWith("SANDBOX")) && (
              <T bold color={c.danger}>
                {t(
                  "Sandbox · includes simulated balances",
                  "Test · soldes simulés",
                )}
              </T>
            )}
            {d.accounts.some((a) => a.bank === "archive") &&
              note(
                t(
                  "Archived accounts are excluded from available money.",
                  "Les comptes archivés sont exclus du disponible.",
                ),
              )}
            {d.links.some(
              (l) =>
                l.error || !l.updated || now - Date.parse(l.updated) > 86400000,
            ) && (
              <Btn
                name={t(
                  "Stale bank data · Retry",
                  "Données périmées · Réessayer",
                )}
                on={() => jump(1, 1)}
              />
            )}
            {[home, finance, calendar, household, groceries][tab]}
            <T center size={12} color={c.muted}>Developed by Alan &amp; Isabel McCann</T>
          </ScrollView>
          <View
            style={{
              flexDirection: "row",
              paddingVertical: 9,
              borderTopWidth: 1,
              borderColor: c.line,
              backgroundColor: c.card,
            }}
          >
            {tabs.map((x, i) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: i === tab }}
                key={x}
                onPress={() => jump(i)}
                style={{
                  flex: 1,
                  alignItems: "center",
                  gap: 4,
                  paddingVertical: 4,
                  minHeight: 53,
                }}
              >
                <View style={{width:46,height:31,borderRadius:13,backgroundColor:i===tab?c.tint:"transparent",alignItems:"center",justifyContent:"center"}}><Ionicons
                  name={icons[i]}
                  color={i === tab ? c.accent : c.muted}
                  size={23}
                /></View>
                <T
                  size={11}
                  color={i === tab ? c.accent : c.muted}
                  bold={i === tab}
                >
                  {x}
                </T>
              </Pressable>
            ))}
          </View>
          {modal && (
            <Sheet
              key={dialogId}
              dialog={modal}
              fr={fr}
              close={() =>
                open((current) => (current === modal ? undefined : current))
              }
              fail={fail}
            />
          )}
        </SafeAreaView>
      </Theme.Provider>
    </SafeAreaProvider>
  );
}
