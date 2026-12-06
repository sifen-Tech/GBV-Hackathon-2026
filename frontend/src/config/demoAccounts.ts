export type DemoAccountRoleKey = "admin" | "advisor" | "reviewer" | "survivor";

export interface DemoAccount {
  key: DemoAccountRoleKey;
  id: string;
  password: string;
}

export const SHOW_DEMO_LOGIN =
  import.meta.env.VITE_SHOW_DEMO_LOGIN === "true";

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    key: "admin",
    id: "ADMIN-001",
    password: "lisa@12life",
  },
  {
    key: "advisor",
    id: "ADV-4e5f1637-b505",
    password: "KzDTBMb2",
  },
  {
    key: "reviewer",
    id: "REV-2026-2G8CE7",
    password: "YzjP9yzRIKUI",
  },
  {
    key: "survivor",
    id: "SF-2026-87V6BG",
    password: "12345678",
  },
];
