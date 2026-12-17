// Typen für die von drizzle-kit erzeugte migrations.js (Expo-Treiber).
declare const migrations: {
  journal: { entries: { idx: number; when: number; tag: string; breakpoints: boolean }[] };
  migrations: Record<string, string>;
};
export default migrations;
