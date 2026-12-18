import * as N from "expo-notifications";
import { Data, iso, shift, dates } from "./model";
N.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
export async function reminders(d: Data) {
  await N.cancelAllScheduledNotificationsAsync();
  if (!d.notify) return;
  const today = iso();
  const days = new Set(
    d.entries
      .filter((e) => !e.done && ["bill", "task", "event"].includes(e.type))
      .flatMap((e) => dates(e, shift(today, 30)))
      .filter((x) => x >= today),
  );
  for (const x of days) {
    const date = new Date(x + "T09:00:00");
    if (+date > Date.now())
      await N.scheduleNotificationAsync({
        content: {
          title: "Isabel",
          body: d.fr
            ? "Consultez votre journée."
            : "Check your household agenda.",
        },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date },
      });
  }
}
