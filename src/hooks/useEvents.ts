import { useEffect, useState } from "react";
import { liveQuery } from "dexie";
import { db } from "../database/db";
import type { CalendarEvent } from "../database/schema";

export function useEvents() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const subscription = liveQuery(() =>
      db.events.orderBy("updatedAt").reverse().toArray()
    ).subscribe({
      next: (rows) => {
        setEvents(rows);
        setLoading(false);
      },
      error: (err) => {
        console.error("Lỗi đọc IndexedDB:", err);
        setLoading(false);
      },
    });
    return () => subscription.unsubscribe();
  }, []);

  return { events, loading };
}
