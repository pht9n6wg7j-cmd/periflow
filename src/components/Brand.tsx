export const Mark = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="8" fill="#005B5B" /><path d="M7 21C13 21 11 11 16 11S19 21 25 11" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /><circle cx="7" cy="21" r="3" fill="#fff" /><circle cx="16" cy="11" r="2.4" fill="#7FD1C7" /><circle cx="25" cy="11" r="3" fill="#fff" /></svg>
);
export const Wordmark = () => <span className="flex items-center gap-2.5"><Mark /><span className="text-[19px] font-semibold tracking-[-0.02em] text-petrol-dark">Peri<span className="text-teal">Flow</span></span></span>;
