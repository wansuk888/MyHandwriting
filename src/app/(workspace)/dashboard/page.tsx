import Link from "next/link";

export default function DashboardPage() {
  return (
    <section className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-medium text-[var(--muted)]">My workspace</p>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      </div>
      <div className="max-w-2xl rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <h2 className="text-base font-semibold">ยังไม่มีตัวอย่างลายมือ</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
          เริ่มจากรวบรวมตัวอย่างลายมือของคุณ ข้อมูลตัวอย่างจะปรากฏในพื้นที่นี้เมื่อมีการบันทึกจริง
        </p>
        <Link
          className="mt-5 inline-flex rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
          href="/collect"
        >
          เริ่มรวบรวมตัวอย่าง
        </Link>
      </div>
    </section>
  );
}
