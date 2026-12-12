import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { Disclosure } from "../../../../components/ui/disclosure";
import { updateReminder } from "../../../mutual-actions";
import type { readContactReminders } from "../../../../modules/mutuals/reminders";

type Reminder = Awaited<ReturnType<typeof readContactReminders>>[number];

function Schedule({ contact, reminder }: { contact: string; reminder?: Reminder }) {
  const utc = reminder?.due_at.toISOString();
  return <form className="grid gap-2" action={updateReminder}>
    <input type="hidden" name="contact" value={contact} />
    {reminder && <input type="hidden" name="reminder" value={reminder.id} />}
    <label className="grid gap-1">Reminder<input className="input" name="title" maxLength={120} required defaultValue={reminder?.title} /></label>
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="grid gap-1">Date<input className="input" type="date" name="day" required defaultValue={utc?.slice(0,10)} /></label>
      <label className="grid gap-1">Time<input className="input" type="time" name="time" required defaultValue={utc?.slice(11,16)} /></label>
      <label className="grid gap-1">UTC offset<input className="input" name="offset" required defaultValue="+00:00" maxLength={6} /></label>
    </div>
    <p className="text-meta text-ink-muted">Use the offset on that date, for example +05:30 for India. Due reminders appear in your private Notifications.</p>
    <Button type="submit" name="operation" value="save">{reminder ? "Save schedule" : "Schedule reminder"}</Button>
  </form>;
}

export function ContactReminders({ contact, items, archived }: { contact: string; items: Reminder[]; archived: boolean }) {
  return <Card as="section" id="reminders" className="space-y-3">
    <h2 className="text-section font-display font-semibold">Private reminders</h2>
    {archived ? <p>Restore this contact to schedule reminders.</p>
      : <Disclosure label="Schedule a reminder"><Schedule contact={contact} /></Disclosure>}
    {items.length > 0 && <ul className="record-list">{items.map((row) => <li key={row.id} className="space-y-2 py-3">
      <p className="font-semibold">{row.title}</p>
      <p className="text-meta text-ink-muted">{row.due_at.toISOString().slice(0,16).replace("T"," ")} UTC · {row.state}</p>
      {!archived && row.state === "scheduled" && <Disclosure label="Edit reminder"><Schedule contact={contact} reminder={row} /></Disclosure>}
      <form action={updateReminder} className="flex flex-wrap gap-2">
        <input type="hidden" name="contact" value={contact} /><input type="hidden" name="reminder" value={row.id} />
        {row.state === "scheduled" && <>
          <Button type="submit" name="operation" value="completed">Complete</Button>
          <Button type="submit" kind="ghost" name="operation" value="dismissed">Dismiss</Button>
          <Button type="submit" kind="ghost" name="operation" value="cancelled">Cancel reminder</Button>
        </>}
        {row.state !== "scheduled" && <Button type="submit" kind="ghost" name="operation" value="delete">Remove reminder</Button>}
      </form>
    </li>)}</ul>}
  </Card>;
}
