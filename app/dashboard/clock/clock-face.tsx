const HOURS = Array.from({ length: 12 }, (_, index) => index + 1);
const MINUTES = Array.from({ length: 60 }, (_, index) => index);

/** A round clock, showing a time in seconds from midnight. */
export default function ClockFace({
  seconds,
  label,
}: {
  seconds: number;
  label: string;
}) {
  const hand = (degrees: number) => `rotate(${degrees} 100 100)`;
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={label} className="w-full">
      <circle
        cx="100"
        cy="100"
        r="94"
        fill="#fff"
        stroke="#18181b"
        strokeWidth="10"
      />
      {MINUTES.map((minute) => (
        <line
          key={minute}
          x1="100"
          x2="100"
          y1="13"
          y2={minute % 5 === 0 ? 24 : 18}
          stroke="#18181b"
          strokeWidth={minute % 5 === 0 ? 3 : 1}
          transform={hand(minute * 6)}
        />
      ))}
      {HOURS.map((hour) => {
        const angle = (hour * Math.PI) / 6;
        return (
          <text
            key={hour}
            // Rounded, so the server and the browser write the same number.
            x={(100 + Math.sin(angle) * 65).toFixed(1)}
            y={(100 - Math.cos(angle) * 65).toFixed(1)}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="19"
            fontWeight="700"
            fill="#18181b"
          >
            {hour}
          </text>
        );
      })}
      <g strokeLinecap="round">
        <line
          x1="100"
          y1="100"
          x2="100"
          y2="56"
          stroke="#18181b"
          strokeWidth="7"
          transform={hand(((seconds / 3600) % 12) * 30)}
        />
        <line
          x1="100"
          y1="100"
          x2="100"
          y2="32"
          stroke="#18181b"
          strokeWidth="5"
          transform={hand(((seconds / 60) % 60) * 6)}
        />
        <line
          x1="100"
          y1="112"
          x2="100"
          y2="26"
          stroke="#dc2626"
          strokeWidth="2"
          transform={hand((seconds % 60) * 6)}
        />
      </g>
      <circle cx="100" cy="100" r="6" fill="#dc2626" />
    </svg>
  );
}
