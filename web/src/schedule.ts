export type DayPlan = { day: string; listening: number[]; reading: number[]; review: string; rest?: boolean; miniTest?: boolean };

const PLANS: DayPlan[] = [
  { day: "Chủ nhật", listening: [], reading: [], review: "Nghỉ hoặc ôn từ vựng nhẹ", rest: true },
  { day: "Thứ Hai", listening: [2, 3], reading: [5, 7], review: "Từ vựng và chữa lỗi" },
  { day: "Thứ Ba", listening: [2, 4], reading: [5, 6], review: "Từ vựng và chữa lỗi" },
  { day: "Thứ Tư", listening: [2, 3], reading: [5, 7], review: "Từ vựng và chữa lỗi" },
  { day: "Thứ Năm", listening: [2, 4], reading: [5, 6], review: "Từ vựng và chữa lỗi" },
  { day: "Thứ Sáu", listening: [2, 3], reading: [5, 7], review: "Ôn lỗi cả tuần" },
  { day: "Thứ Bảy", listening: [1, 2, 3, 4], reading: [5, 6, 7], review: "Chữa kỹ toàn bộ", miniTest: true },
];

export function planForDate(date: Date): DayPlan { return PLANS[date.getDay()]; }
export function localDayKey(date: Date): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
