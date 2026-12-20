type PlaceholderPageProps = Readonly<{
  title: string;
  description: string;
}>;

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="max-w-2xl text-sm leading-6 text-[var(--muted)]">{description}</p>
    </section>
  );
}
