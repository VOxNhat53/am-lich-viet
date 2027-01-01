import { createHashRouter } from "react-router-dom";
import { AppLayout } from "../components/Layout/AppLayout";
import { CalendarView } from "../components/Calendar/CalendarView";
import { EventsPage } from "../components/EventCard/EventsPage";
import { RemindersPage } from "../components/Reminder/RemindersPage";
import { SettingsPage } from "../components/Layout/SettingsPage";

export const router = createHashRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <CalendarView /> },
      { path: "events", element: <EventsPage /> },
      { path: "reminders", element: <RemindersPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
]);
