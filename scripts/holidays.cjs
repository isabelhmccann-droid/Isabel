const Holidays = require("date-holidays");
const output = {};
for (const province of Object.keys(new Holidays("CA").getStates("CA"))) {
  const days = {};
  for (const lang of ["en", "fr"]) {
    const cal = new Holidays("CA", province, { languages: [lang, "en"] });
    for (let year = 2026; year <= 2031; year++)
      for (const h of cal
        .getHolidays(year)
        .filter((h) => h.type === "public")) {
        (days[h.date.slice(0, 10)] ??= []).push(h.name);
      }
  }
  output[province] = days;
}
require("fs").writeFileSync(
  "src/holidays.json",
  JSON.stringify(output, null, 2),
);
