/**
 * The Google profile photo over an avatar's initials (put it inside a `relative overflow-hidden
 * rounded-full` circle). If the photo can't load, it hides and the initials show.
 */
export function AvatarPhoto({ src }: { src?: string }) {
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small remote photo; the optimizer adds nothing
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={(e) => {
        e.currentTarget.hidden = true;
      }}
      className="absolute inset-0 size-full object-cover"
    />
  );
}
