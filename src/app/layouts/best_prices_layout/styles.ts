import { StyleSheet } from "react-native";
import {
  APP_BACKGROUND,
  APP_HEADER_BACKGROUND,
  APP_SURFACE,
} from "../../styles/theme";

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: {
    backgroundColor: APP_HEADER_BACKGROUND,
    paddingBottom: 8,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  filterButton: {
    borderWidth: 1,
    borderColor: "#D9EAFB",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: APP_SURFACE,
  },
  filterButtonActive: { backgroundColor: "#208AEF", borderColor: "#208AEF" },
  filterButtonText: { fontSize: 12, fontWeight: "600", color: "#208AEF" },
  filterButtonTextActive: { color: "#fff" },
  listContent: { paddingHorizontal: 12, paddingBottom: 16, gap: 12 },
  emptyState: {
    fontSize: 14,
    color: "#667085",
    textAlign: "center",
    paddingVertical: 24,
  },
});
