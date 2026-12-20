export const THAI_TEST_CORPUS = [
  "กา",
  "เก",
  "แก",
  "โก",
  "ใจ",
  "ไฟ",
  "กิ",
  "กี",
  "กึ",
  "กื",
  "กุ",
  "กู",
  "ก่า",
  "ก้า",
  "ก๊า",
  "ก๋า",
  "น้ำ",
  "เก่ง",
  "เสื้อ",
  "ผู้ใหญ่",
  "สวัสดี",
  "กรุงเทพฯ",
] as const;

export const THAI_SAMPLE_RENDERER_TEXT = "กุ้";

export type ThaiCorpusEntry = (typeof THAI_TEST_CORPUS)[number];
