// Run navigation and form handlers with native boundaries replaced in memory.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { create, act } = require("react-test-renderer");
const Module = require("node:module");
const { initial } = require("../src/model.ts");
global.IS_REACT_ACT_ENVIRONMENT = true;
test("dashboard, local profile, income, all five tabs and language switch", async () => {
  let data = initial();
  const original = Module._load;
  const mocks = {
    "react-native": {
      View: "view",
      Text: "text",
      Pressable: "press",
      ScrollView: "scroll",
      TextInput: "input",
      Modal: "modal",
      KeyboardAvoidingView: "keyboard",
      ActivityIndicator: "busy",
      AppState: { addEventListener: () => ({ remove() {} }) },
      Alert: { alert(title, message, actions) {
        if (title==="Keep the transaction and undo this match?") return actions[1].onPress()
        if(title==="Import complete")return
        assert.fail(title)
      } },
      useColorScheme: () => "light",
    },
    "react-native-safe-area-context": {
      SafeAreaProvider: "provider",
      SafeAreaView: "safe",
    },
    "expo-status-bar": { StatusBar: "status" },
    "expo-crypto": { randomUUID: require("node:crypto").randomUUID },
    "@expo/vector-icons/Ionicons": "icon",
    "expo-calendar": {},
    "expo-local-authentication": {},
    "expo-notifications": {},
    "./src/local": {
      load: async () => data,
      pickStatement:async()=>({pdf:false,text:"Date,Description,Amount,ID\n"+data.tx.find(x=>x.name==="Rent transfer").date+",Rental payment,-1000,external-id"}),
      save: async (d) => {
        data = d;
      },
    },
    "./src/bank": {},
    "./src/online": {download:async()=>{throw Error("No internet")}},
    "./src/reminders": { reminders: async () => {} },
  };
  Module._load = function (name, ...rest) {
    return mocks[name] ?? original.call(this, name, ...rest);
  };
  let app;
  try {
    const App = require("../App.tsx").default;
    await act(async () => {
      app = create(React.createElement(App,{family:{owner:"family",email:"test@example.com",signOut:async()=>{}}}));
    });
    const tap = async (label) => {
      const target = app.root
        .findAllByType("press")
        .findLast(
          (p) =>
            p.props.accessibilityLabel === label ||
            p.findAllByType("text").some((t) => t.children.join("") === label),
        );
      assert.ok(target, label);
      await act(async () => {
        await target.props.onPress();
      });
    };
    const input = async (label, value) =>
      act(async () =>
        app.root
          .findAllByType("input")
          .find((p) => p.props.accessibilityLabel === label)
          .props.onChangeText(value),
      );
    await tap("Add a person");
    await input("Name", "Jo");
    await tap("Save");
    assert.equal(data.people[0].name, "Jo");
    await tap("Add");
    await tap("Income");
    await input("Name", "Paycheque");
    await input("Amount", "2345.67");
    await tap("Save");
    assert.equal(data.tx[0].amount, 234567);
    await tap("Money");
    await tap("Week");
    assert.ok(app.root.findAllByType("press").some(p=>p.props.accessibilityState?.selected===true&&p.findAllByType("text").some(t=>t.children.join("")==="Week")));
    await tap("Next period");
    await tap("Current");
    await tap("Month");
    await tap("What if?");
    const before=JSON.stringify(data.tx);
    await input("Extra spending · CAD","100");
    assert.ok(app.root.findAllByType("text").some(t=>t.children.join("")==="Scenario surplus"));
    assert.equal(JSON.stringify(data.tx),before);
    await tap("Activity");
    await input("Search transactions","Paycheque");
    assert.ok(app.root.findAllByType("text").some(t=>t.children.join("")==="Paycheque"));
    await tap("Clear");
    for(const [name,amount] of [["Coffee","5"],["Rent transfer","1000"]]){
      await tap("Expense")
      await input("Name",name)
      await input("Amount",amount)
      await tap("Save")
    }
    await tap("Plan")
    await tap("Bill")
    await input("Name","Apartment")
    await input("Amount CAD","1000")
    await tap("Save")
    await tap("Apartment")
    await tap("Paid")
    const labels=()=>app.root.findAllByType("text").map(x=>x.children.join(""))
    assert.ok(!labels().some(x=>x.startsWith("Coffee · ")))
    await tap(labels().find(x=>x.startsWith("Rent transfer · ")))
    await tap("Use existing transaction")
    assert.equal(data.tx.length,3)
    assert.equal(data.entries[0].done,true)
    await tap("Activity")
    await tap("Rent transfer")
    await tap("Undo match")
    assert.ok(!data.entries[0].done)
    assert.equal(data.tx.length,3)
    await tap("Expense")
    await input("Name","Coffee")
    await input("Amount","5")
    await tap("Save")
    assert.ok(labels().includes("Possible duplicate"))
    assert.equal(data.tx.length,3)
    await tap("Add a separate transaction")
    assert.equal(data.tx.length,4)
    await tap("Import")
    await tap("Transaction export · CSV / OFX / QFX / QBO")
    await tap("Choose file")
    await tap("Import transactions")
    assert.ok(labels().includes("Possible duplicates"))
    assert.equal(data.tx.length,4)
    await tap("Add separately")
    await tap("Import selected")
    assert.equal(data.tx.length,5)

    for (const tab of [
      "Money",
      "Accounts",
      "Activity",
      "Plan",
      "Canada",
      "Calendar",
      "Family",
      "Shopping",
      "Today",
    ])
      await tap(tab);
    await tap("Money");
    await tap("Subscriptions");
    await tap("Add subscription");
    await input("Name","Family streaming");
    await input("Amount CAD","14.99");
    await tap("Quarterly");
    await tap("Save");
    assert.equal(data.entries[0].repeat,"quarterly");
    assert.equal(data.entries[0].subscription.state,"active");
    await tap("Family streaming");
    assert.ok(labels().includes("$59.96"));
    await tap("Family streaming");
    const tapRenewal=async()=>{
      const row=app.root.findAllByType("press").find(p=>p.findAllByType("text").some(x=>x.children.join("")==="Family streaming"));
      await act(async()=>row.props.onPress());
    }
    await tapRenewal();
    await tap("Pause tracking");
    assert.equal(data.entries[0].done,true);
    await tapRenewal();
    await tap("Resume tracking");
    assert.equal(data.entries[0].subscription.state,"active");
    await tapRenewal();
    await tap("Record payment");
    await tap("Save");
    assert.equal(data.tx[0].category,"Subscriptions");
    assert.equal(data.tx[0].amount,-1499);
    await tap("Settings");
    await tap("Français");
    await tap("Save");
    assert.equal(data.fr, true);
    await tap("Argent");
    await tap("Comptes");
  } finally {
    Module._load = original;
    if (app) await act(async () => app.unmount());
  }
});
