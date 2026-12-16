export function Core({ state }: { state: string }) {
  return (
    <div className="orb" data-state={state}>
      <svg viewBox="0 0 720 320" aria-hidden="true">
        <defs>
          <radialGradient id="halo">
            <stop stopColor="#1dbec5" stopOpacity=".26" />
            <stop offset="1" stopColor="#0485ac" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wave">
            <stop stopColor="#38bdf8" stopOpacity="0" />
            <stop offset=".5" stopColor="#40ded6" />
            <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <ellipse cx="360" cy="155" rx="325" ry="205" fill="url(#halo)" />
        {Array.from({ length: 19 }, (_, i) => (
          <path
            key={i}
            className="core-wave"
            stroke="url(#wave)"
            opacity=".47"
            strokeWidth=".85"
            fill="none"
            d={`M0 155 Q85 ${92 + i * 6} 145 155 T260 155 T370 155 T480 155 T590 155 T720 155`}
          />
        ))}
        <g
          transform="translate(360 151)"
          fill="none"
          stroke="var(--orbit, #40ded6)"
        >
          <g className="spin">
            {[89, 96, 111, 124, 137].map((r, i) => (
              <circle
                key={r}
                r={r}
                opacity={[0.6, 0.3, 0.65, 0.3, 0.42][i]}
                strokeWidth={i === 2 ? 5 : 1}
                strokeDasharray={
                  ["160 9 30 8", "1 4", "1 5", "67 15", "2 10"][i]
                }
              />
            ))}
            {[0, 120, 240].map((n) => (
              <g key={n} transform={`rotate(${n})`}>
                <path d="M-32 -119 A124 124 0 0 1 32 -119" strokeWidth="2.5" />
                <circle cx="0" cy="-137" r="3" fill="#dffffe" />
              </g>
            ))}
          </g>
          <circle r="82" fill="#091d29" strokeOpacity=".5" />
          <circle r="75" strokeOpacity=".35" strokeDasharray="2 3" />
          {Array.from({ length: 88 }, (_, i) => (
            <circle
              key={i}
              cx={Math.sin(i * 11) * (150 + i * 2)}
              cy={Math.cos(i * 7) * 135}
              r={i % 4 === 0 ? 1.6 : 0.7}
              opacity={0.12 + (i % 5) * 0.1}
              fill="#75fbff"
              stroke="none"
            />
          ))}
          <image
            href="/vyron.svg"
            width="96"
            height="96"
            x="-48"
            y="-52"
            className="mark"
          />
        </g>
      </svg>
      <strong role="status">{state}</strong>
    </div>
  );
}
