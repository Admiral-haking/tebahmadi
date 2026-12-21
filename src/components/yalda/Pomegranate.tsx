export default function Pomegranate() {
  return <svg viewBox="0 0 64 72" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="pomegranate-fill" cx="30%" cy="24%" r="80%">
        <stop stopColor="#f87565" /><stop offset=".48" stopColor="#b51937" /><stop offset="1" stopColor="#671027" />
      </radialGradient>
    </defs>
    <path d="M24 18 18 5l11 6 3-10 5 10 10-6-7 14Z" fill="#b62c3c" stroke="#e6be73" strokeWidth="1.5" />
    <path d="M32 17C13 15 3 28 5 46c2 15 14 23 27 23s25-8 27-23C61 28 51 15 32 17Z" fill="url(#pomegranate-fill)" stroke="#d69458" strokeWidth="1.5" />
    <path d="M13 37c2-9 7-14 15-17" fill="none" stroke="#ffd0a6" strokeWidth="3" strokeLinecap="round" opacity=".65" />
  </svg>;
}
