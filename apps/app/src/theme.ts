import { useColorScheme } from "react-native";

const light = {
  bg: "#F6F7F9",
  card: "#FFFFFF",
  text: "#14161A",
  muted: "#667085",
  border: "#E4E7EC",
  accent: "#1F6FEB",
  accentText: "#FFFFFF",
  up: "#12805C",
  down: "#C0362C",
};

const dark: typeof light = {
  bg: "#0E1014",
  card: "#171A20",
  text: "#F2F4F7",
  muted: "#98A2B3",
  border: "#2A2F37",
  accent: "#4C8DFF",
  accentText: "#FFFFFF",
  up: "#3CCB8F",
  down: "#FF6B5E",
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}
