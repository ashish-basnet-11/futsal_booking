import { StyleSheet, View } from 'react-native';

export type TabIconName = 'court' | 'bookings' | 'goal' | 'account';

/** Small line icons made from plain views, so the app doesn't need an icon library. */
export function TabIcon({ name, color }: { name: TabIconName; color: string }) {
  const line = { borderColor: color };
  const fill = { backgroundColor: color };
  return (
    <View style={styles.icon} aria-hidden importantForAccessibility="no-hide-descendants">
      {name === 'court' && (
        <View style={[styles.court, line]}>
          <View style={[styles.halfway, fill]} />
          <View style={[styles.circle, line]} />
        </View>
      )}
      {name === 'bookings' && (
        <View style={[styles.sheet, line]}>
          <View style={[styles.sheetTop, fill]} />
          <View style={[styles.mark, fill]} />
        </View>
      )}
      {name === 'goal' && (
        <View style={[styles.goal, line]}>
          <View style={[styles.goalBall, fill]} />
        </View>
      )}
      {name === 'account' && (
        <>
          <View style={[styles.head, line]} />
          <View style={[styles.shoulders, line]} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 24, height: 20, alignItems: 'center', justifyContent: 'center' },
  court: { width: 24, height: 17, borderWidth: 2, borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
  halfway: { position: 'absolute', width: 2, top: 0, bottom: 0 },
  circle: { width: 9, height: 9, borderRadius: 5, borderWidth: 2 },
  sheet: { width: 18, height: 19, borderWidth: 2, borderRadius: 3, overflow: 'hidden' },
  sheetTop: { height: 4 },
  mark: { position: 'absolute', right: 2, bottom: 2, width: 5, height: 5, borderRadius: 1 },
  goal: { width: 24, height: 16, borderWidth: 2, borderBottomWidth: 0, justifyContent: 'flex-end' },
  goalBall: { width: 7, height: 7, borderRadius: 4, marginLeft: 4 },
  head: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, marginBottom: 1 },
  shoulders: {
    width: 18,
    height: 9,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
  },
});
