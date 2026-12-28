import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTheme } from "@/theme/context";
import { pillText } from "@/utility/feed";

type NewStoriesPillProps = { list: string; count: number; onPress: () => void };

const NewStoriesPill = ({ list, count, onPress }: NewStoriesPillProps) => {
  const { colors } = useTheme();
  const { text, accessibilityLabel } = pillText(list, count);

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <TouchableOpacity
        onPress={onPress}
        style={[styles.pill, { backgroundColor: colors.link }]}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        <Text style={[styles.text, { color: colors.primary }]}>{text}</Text>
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
