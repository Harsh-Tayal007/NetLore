export const themeCookie = "netlore-theme";
export const glassCookie = "netlore-glass";
export const themeChrome = { light: "#F2F5FB", dark: "#070A12" } as const;

export type Theme = "system" | "light" | "dark";

export function readTheme(value: string | undefined): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

export function themeIsDark(theme: Theme, systemIsDark: boolean | undefined) {
  return theme === "system" ? systemIsDark : theme === "dark";
}
