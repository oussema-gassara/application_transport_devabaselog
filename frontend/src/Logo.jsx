export default function Logo({ inverse = false }) {
  return (
    <svg className={'brand-mark' + (inverse ? ' inverse-mark' : '')} viewBox="0 0 164 78" role="img" aria-label="Wassel, transport interurbain">
      <path className="bus-body" d="M17 14 49 61 82 21 114 61 146 14" />
      <path className="bus-window" d="m23 18 10 15m8 12 9 13m28-28 10 15m8 12 9 13m26-40 10-15" />
      <path className="bus-roof" d="M17 14h22m43 7h22m42-7h-18" />
      <circle className="bus-wheel" cx="49" cy="61" r="11" />
      <circle className="bus-hub" cx="49" cy="61" r="4" />
      <circle className="bus-wheel" cx="114" cy="61" r="11" />
      <circle className="bus-hub" cx="114" cy="61" r="4" />
    </svg>
  );
}
