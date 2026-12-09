import type { Metadata } from "next";
import { getEvents } from "@/lib/api";
import { Timetable } from "./Timetable";

export const metadata: Metadata = { title: "Расписание лекций" };

export default async function TimetablePage() {
  return <Timetable events={await getEvents()} />;
}
