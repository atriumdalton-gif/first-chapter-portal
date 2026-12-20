import { requireRole } from "@/lib/auth";
import { Flash, type SP } from "@/components/Flash";
import { saveSettings } from "../actions";

export default async function Settings({ searchParams }: { searchParams: SP }) {
  const u = await requireRole("parent");
  return (
    <>
      <Flash sp={await searchParams} />
      <h1>Settings</h1>
      <div className="card" style={{ maxWidth: 520 }}>
        <form className="stack" action={saveSettings}>
          <label>Name<input name="name" defaultValue={u.name} /></label>
          <label>Email<input value={u.email} disabled /></label>
          <label>Mobile<input name="phone" defaultValue={u.phone ?? ""} /></label>
          <label style={{ display: "flex", gap: ".5rem", fontWeight: 400 }}><input type="checkbox" name="email_reminders" defaultChecked={!!u.email_reminders} style={{ width: "auto" }} /> Email reminders and tutor-note alerts</label>
          <label style={{ display: "flex", gap: ".5rem", fontWeight: 400 }}><input type="checkbox" name="sms_reminders" defaultChecked={!!u.sms_reminders} style={{ width: "auto" }} /> Text reminders the day before</label>
          <button className="gold">Save</button>
        </form>
      </div>
    </>
  );
}
