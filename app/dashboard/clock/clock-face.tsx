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
    <svg
      viewBox="0 0 200 200"
      role="img"
      aria-label={label}
      className="w-full text-zinc-800 dark:text-zinc-100"
    >
      <circle
        cx="100"
        cy="100"
        r="97"
        strokeWidth="2"
        className="fill-zinc-50 stroke-zinc-300 dark:fill-zinc-900 dark:stroke-zinc-700"
      />
      {MINUTES.map((minute) => (
        <line
          key={minute}
          x1="100"
          x2="100"
          y1="9"
          y2={minute % 5 === 0 ? 17 : 12}
          stroke="currentColor"
          strokeWidth={minute % 5 === 0 ? 2 : 1}
          opacity={minute % 5 === 0 ? 0.7 : 0.3}
          transform={hand(minute * 6)}
        />
      ))}
      {HOURS.map((hour) => {
        const angle = (hour * Math.PI) / 6;
        return (
          <text
            key={hour}
            // Rounded, so the server and the browser write the same number.
            x={(100 + Math.sin(angle) * 71).toFixed(1)}
            y={(100 - Math.cos(angle) * 71).toFixed(1)}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="16"
            fontWeight="500"
            fill="currentColor"
          >
            {hour}
          </text>
        );
      })}
      <g strokeLinecap="round" stroke="currentColor">
        <line
          x1="100"
          y1="100"
          x2="100"
          y2="58"
          strokeWidth="5"
          transform={hand(((seconds / 3600) % 12) * 30)}
        />
        <line
          x1="100"
          y1="100"
          x2="100"
          y2="36"
          strokeWidth="3.5"
          transform={hand(((seconds / 60) % 60) * 6)}
        />
        <line
          x1="100"
          y1="114"
          x2="100"
          y2="26"
          strokeWidth="1.5"
          className="stroke-blue-600 dark:stroke-blue-400"
          transform={hand((seconds % 60) * 6)}
        />
      </g>
      <circle
        cx="100"
        cy="100"
        r="4.5"
        className="fill-blue-600 dark:fill-blue-400"
      />
    </svg>
  );
}
