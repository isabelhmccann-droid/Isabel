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
      Alert: { alert: assert.fail },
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
      app = create(React.createElement(App));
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
