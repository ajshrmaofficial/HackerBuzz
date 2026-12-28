import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTheme } from "@/theme/context";

const NewStoriesPill = ({ count, onPress }: { count: number; onPress: () => void }) => {
  const { colors } = useTheme();
  const label = `${count} new ${count === 1 ? "story" : "stories"}`;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <TouchableOpacity
        onPress={onPress}
        style={[styles.pill, { backgroundColor: colors.link }]}
        accessibilityRole="button"
        accessibilityLabel={`Show ${label}`}
      >
        <Text style={[styles.text, { color: colors.primary }]}>{`↑ ${label}`}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { position: "absolute", top: 8, left: 0, right: 0, alignItems: "center" },
  pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, elevation: 4 },
  text: { fontSize: 13, fontWeight: "600" },
});

export default NewStoriesPill;
