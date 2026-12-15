/** A person: their Google picture, or their initials on navy mist. Circles stay circles (DESIGN.md Shapes). */
export function Avatar({ name, email, image, size = 32 }: { name?: string | null; email?: string | null; image?: string | null; size?: number }) {
  const who = (name || email || "?").trim();
  const initials = (who.includes("@") ? who[0] : who.split(/\s+/).slice(0, 2).map((w) => w[0]).join("")).toUpperCase();
  const box = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element -- a Google URL of any host; no Next image config for it
    <img src={image} alt="" width={size} height={size} referrerPolicy="no-referrer" style={box} className="shrink-0 rounded-full bg-primary-tint object-cover" />
  ) : (
    <span aria-hidden style={box} className="inline-flex shrink-0 items-center justify-center rounded-full bg-primary-tint font-semibold text-primary select-none">
      {initials}
    </span>
  );
}
