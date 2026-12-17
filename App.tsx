import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

const features = [
  {
    number: '01',
    title: 'A fresh start',
    description: 'Your app has its own home, ready for the idea you want to bring to life.',
  },
  {
    number: '02',
    title: 'Built to grow',
    description: 'A lightweight foundation that can expand without carrying unnecessary baggage.',
  },
  {
    number: '03',
    title: 'Easy to release',
    description: 'The Android APK build process is prepared and documented in this repository.',
  },
];

export default function App() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.mark}>
            <Text style={styles.markText}>I</Text>
          </View>
          <Text style={styles.eyebrow}>A NEW PROJECT, BUILT YOUR WAY</Text>
          <Text style={styles.title}>Welcome to{'
'}Isabel.</Text>
          <Text style={styles.subtitle}>
            Your new app starts here. The foundation is ready; now the fun part is deciding what to build.
          </Text>
          <View style={styles.statusPill}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>PROJECT STARTER READY</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>THE FOUNDATION</Text>
          {features.map((feature) => (
            <View key={feature.number} style={styles.feature}>
              <Text style={styles.featureNumber}>{feature.number}</Text>
              <View style={styles.featureCopy}>
                <Text style={styles.featureTitle}>{feature.title}</Text>
                <Text style={styles.featureDescription}>{feature.description}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerTitle}>Made for the next big idea.</Text>
          <Text style={styles.footerText}>Start simple. Build thoughtfully. Make it yours.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#10131B',
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 34,
    paddingBottom: 36,
  },
  header: {
    paddingTop: 8,
    paddingBottom: 38,
  },
  mark: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#D9B98C',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 30,
  },
  markText: {
    color: '#171923',
    fontSize: 25,
    fontWeight: '800',
  },
  eyebrow: {
    color: '#D9B98C',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.1,
    marginBottom: 14,
  },
  title: {
    color: '#F7F4EF',
    fontSize: 48,
    lineHeight: 53,
    fontWeight: '800',
    letterSpacing: -1.8,
  },
  subtitle: {
    color: '#A8ADBA',
    fontSize: 16,
    lineHeight: 25,
    marginTop: 18,
    maxWidth: 420,
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#202631',
    borderRadius: 30,
    paddingHorizontal: 13,
    paddingVertical: 9,
    marginTop: 25,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#8CC9A2',
    marginRight: 9,
  },
  statusText: {
    color: '#D8E3DC',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  section: {
    borderTopWidth: 1,
    borderTopColor: '#2A303B',
    paddingTop: 25,
  },
  sectionLabel: {
    color: '#818999',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.8,
    marginBottom: 8,
  },
  feature: {
    flexDirection: 'row',
    paddingVertical: 17,
    borderBottomWidth: 1,
    borderBottomColor: '#252B35',
  },
  featureNumber: {
    color: '#D9B98C',
    fontSize: 12,
    fontWeight: '700',
    width: 42,
    paddingTop: 2,
  },
  featureCopy: {
    flex: 1,
  },
  featureTitle: {
    color: '#F2F0EB',
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 5,
  },
  featureDescription: {
    color: '#9BA2B0',
    fontSize: 14,
    lineHeight: 21,
  },
  footer: {
    marginTop: 'auto',
    paddingTop: 38,
  },
  footerTitle: {
    color: '#F2F0EB',
    fontSize: 18,
    fontWeight: '700',
  },
  footerText: {
    color: '#858D9C',
    fontSize: 13,
    marginTop: 7,
  },
});
